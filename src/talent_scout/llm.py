"""Model-agnostic LLM factory supporting Cloud and Local providers."""

import json
import os
import re
import threading
import time
from typing import Any, Optional, Type, TypeVar

from dotenv import load_dotenv
from langchain_core.language_models.chat_models import BaseChatModel
from pydantic import BaseModel

load_dotenv()

class _RateLimiter:
    """Thread-safe concurrency cap + minimum spacing between LLM API calls."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._last_call = 0.0
        self._sem_limit = max(1, int(os.getenv("LLM_MAX_CONCURRENCY", "2")))
        self._sem = threading.Semaphore(self._sem_limit)

    def acquire(self) -> threading.Semaphore:
        min_interval = max(0.0, float(os.getenv("LLM_MIN_INTERVAL_SEC", "0.4")))
        self._sem.acquire()
        with self._lock:
            now = time.monotonic()
            wait = min_interval - (now - self._last_call)
            if wait > 0:
                time.sleep(wait)
            self._last_call = time.monotonic()
        return self._sem


_RATE_LIMITER = _RateLimiter()


def acquire_rate_limit(llm: Any) -> Optional[threading.Semaphore]:
    """Acquire rate-limit slot for real LangChain BaseChatModel instances (no-op for test fakes)."""
    if isinstance(llm, BaseChatModel):
        return _RATE_LIMITER.acquire()
    return None

T = TypeVar("T", bound=BaseModel)

SUPPORTED_PROVIDERS: tuple[str, ...] = (
    "gemini",
    "openai",
    "anthropic",
    "groq",
    "ollama",
    "openai_compatible",
)

DEFAULT_MODELS: dict[str, str] = {
    "gemini": "gemini-3.8-flash",
    "openai": "gpt-4o-mini",
    "anthropic": "claude-3-5-sonnet-latest",
    "groq": "openai/gpt-oss-20b",
    "ollama": "llama3.2",
    "openai_compatible": "local-model",
}


def get_llm(
    provider: Optional[str] = None,
    model: Optional[str] = None,
    api_key: Optional[str] = None,
    base_url: Optional[str] = None,
    temperature: float = 0.0,
) -> BaseChatModel:
    """Instantiate a LangChain chat model from explicit args or environment variables.

    Supports:
    - Cloud: 'gemini', 'openai', 'anthropic'
    - Local: 'ollama', 'openai_compatible' (LM Studio, vLLM, etc.)
    """
    load_dotenv(override=True)
    chosen_provider = (provider or os.getenv("LLM_PROVIDER", "gemini")).strip().lower()
    if chosen_provider not in SUPPORTED_PROVIDERS:
        supported = ", ".join(SUPPORTED_PROVIDERS)
        raise ValueError(f"Unsupported LLM_PROVIDER '{chosen_provider}'. Choose from: {supported}")

    chosen_model = (model or os.getenv("LLM_MODEL", "")).strip() or DEFAULT_MODELS.get(chosen_provider, "")
    if not chosen_model:
        raise ValueError("LLM_MODEL must be set in .env (or passed explicitly).")

    if chosen_provider == "gemini":
        from langchain_google_genai import ChatGoogleGenerativeAI

        key = api_key or os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
        if not key:
            raise ValueError("GEMINI_API_KEY is required when LLM_PROVIDER=gemini.")
        return ChatGoogleGenerativeAI(
            model=chosen_model,
            google_api_key=key,
            temperature=temperature,
            max_retries=1,
        )

    if chosen_provider == "openai":
        from langchain_openai import ChatOpenAI

        key = api_key or os.getenv("OPENAI_API_KEY")
        if not key:
            raise ValueError("OPENAI_API_KEY is required when LLM_PROVIDER=openai.")
        return ChatOpenAI(model=chosen_model, api_key=key, temperature=temperature)

    if chosen_provider == "anthropic":
        from langchain_anthropic import ChatAnthropic

        key = api_key or os.getenv("ANTHROPIC_API_KEY")
        if not key:
            raise ValueError("ANTHROPIC_API_KEY is required when LLM_PROVIDER=anthropic.")
        return ChatAnthropic(model=chosen_model, api_key=key, temperature=temperature)

    if chosen_provider == "groq":
        from langchain_groq import ChatGroq

        key = api_key or os.getenv("GROQ_API_KEY")
        if not key:
            raise ValueError("GROQ_API_KEY is required when LLM_PROVIDER=groq.")
        return ChatGroq(model=chosen_model, api_key=key, temperature=temperature, max_retries=1, max_tokens=3000)

    if chosen_provider == "ollama":
        from langchain_ollama import ChatOllama

        url = base_url or os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
        return ChatOllama(model=chosen_model, base_url=url, temperature=temperature)

    # openai_compatible (LM Studio, vLLM, LocalAI, etc.)
    from langchain_openai import ChatOpenAI

    url = base_url or os.getenv("LOCAL_LLM_BASE_URL", "http://localhost:1234/v1")
    key = api_key or os.getenv("LOCAL_LLM_API_KEY", "not-needed")
    return ChatOpenAI(
        model=chosen_model,
        base_url=url,
        api_key=key,
        temperature=temperature,
    )


def _compact_schema_hint(schema: Type[BaseModel]) -> str:
    """Build a tiny, token-efficient JSON shape description from a Pydantic model."""
    lines: list[str] = []
    for name, field in schema.model_fields.items():
        ann = field.annotation
        if isinstance(ann, type) and issubclass(ann, BaseModel):
            sub = ", ".join(ann.model_fields.keys())
            lines.append(f'  "{name}": {{ {sub} }}')
        elif hasattr(ann, "__args__") and ann.__args__:
            inner = ann.__args__[0]
            if isinstance(inner, type) and issubclass(inner, BaseModel):
                sub = ", ".join(inner.model_fields.keys())
                lines.append(f'  "{name}": [{{ {sub} }}]')
            else:
                lines.append(f'  "{name}": {getattr(ann, "__name__", str(ann))}')
        else:
            lines.append(f'  "{name}": {getattr(ann, "__name__", str(ann))}')
    return "{\n" + ",\n".join(lines) + "\n}"


def invoke_structured_with_retry(
    llm: BaseChatModel,
    schema: Type[T],
    messages: list[Any],
    max_attempts: int = 3,
) -> T:
    """Invoke an LLM with structured output and retry with backoff on rate limits/malformed output."""
    from langchain_core.messages import SystemMessage

    structured = llm.with_structured_output(schema)
    use_json_mode = False
    last_err: Optional[Exception] = None
    for attempt in range(max_attempts):
        sem = acquire_rate_limit(llm)
        try:
            if use_json_mode:
                shape = _compact_schema_hint(schema)
                json_hint = SystemMessage(
                    content=f"Respond with a single valid JSON object matching this exact structure:\n{shape}"
                )
                active_structured = llm.with_structured_output(schema, method="json_mode")
                result = active_structured.invoke([json_hint, *messages])
            else:
                result = structured.invoke(messages)
            if isinstance(result, schema):
                return result
            return schema.model_validate(result)
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            msg = str(exc).lower()
            # Fail fast on auth or missing-model errors
            if any(code in msg for code in ("401", "403", "404", "not_found", "authentication")):
                break
            if "tool_use_failed" in msg:
                use_json_mode = True
            if attempt < max_attempts - 1:
                is_rate_limit = any(
                    tok in msg for tok in ("429", "rate_limit", "resource_exhausted", "quota", "timeout")
                )
                if is_rate_limit:
                    match = re.search(r"try again in (\d+(?:\.\d+)?)s", msg)
                    delay = min(float(match.group(1)) + 0.5, 30.0) if match else 3.0 * (attempt + 1)
                else:
                    delay = 0.75 * (attempt + 1)
                time.sleep(delay)
        finally:
            if sem is not None:
                sem.release()
    raise RuntimeError(f"Structured output failed for {schema.__name__} after {max_attempts} attempts: {last_err}")
