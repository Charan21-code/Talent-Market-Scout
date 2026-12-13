"""FastAPI + SSE backend for the Talent Market Scout Agent."""

from datetime import datetime, timezone
import json
import os
import sqlite3
import time
import uuid
from pathlib import Path
from typing import Any, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from langgraph.types import Command
from pydantic import BaseModel

from talent_scout.graph import build_graph, create_sqlite_checkpointer
from talent_scout.llm import DEFAULT_MODELS, SUPPORTED_PROVIDERS

load_dotenv(override=True)

app = FastAPI(title="Talent Market Scout Agent API", version="0.2.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

_graph = None


def get_graph():
    """Lazily initialize the persistent SQLite-backed LangGraph instance."""
    global _graph
    if _graph is None:
        _graph = build_graph(checkpointer=create_sqlite_checkpointer())
    return _graph


_RUNS_DB_PATH = Path(".scout_cache/runs.db")
_runs_db_initialized = False


def _runs_conn() -> sqlite3.Connection:
    global _runs_db_initialized
    _RUNS_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(_RUNS_DB_PATH), timeout=30.0, check_same_thread=False)
    if not _runs_db_initialized:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS runs (
                thread_id TEXT PRIMARY KEY,
                role TEXT,
                location TEXT,
                currency TEXT,
                postings_count INTEGER,
                rating TEXT,
                created_at TEXT,
                payload_json TEXT
            )
            """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_runs_created_at ON runs(created_at DESC)"
        )
        conn.commit()
        _runs_db_initialized = True
    return conn


def _save_run(payload: dict[str, Any]) -> None:
    brief = payload.get("brief_json") or {}
    stats = payload.get("analytics_summary") or {}
    outlook = (brief.get("hiring_outlook") or {}).get("rating") or "N/A"
    with _runs_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO runs
            (thread_id, role, location, currency, postings_count, rating, created_at, payload_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload["thread_id"],
                payload.get("role") or "Unknown Role",
                payload.get("location") or "Unknown Location",
                payload.get("currency") or "USD",
                int(stats.get("total_postings") or 0),
                outlook,
                datetime.now(timezone.utc).isoformat(),
                json.dumps(payload, default=str),
            ),
        )
        conn.commit()


class StartScoutRequest(BaseModel):
    raw_request: str
    draft_jd: Optional[str] = None
    currency: str = "USD"
    date_days: int = 30
    skip_plan_review: bool = True
    user_id: str = "web_user"
    llm_provider: Optional[str] = None
    llm_model: Optional[str] = None
    llm_api_key: Optional[str] = None
    llm_base_url: Optional[str] = None
    jobs_provider: Optional[str] = None


class ResumeScoutRequest(BaseModel):
    thread_id: str
    resume_value: Any
    llm_provider: Optional[str] = None
    llm_model: Optional[str] = None
    llm_api_key: Optional[str] = None
    llm_base_url: Optional[str] = None
    jobs_provider: Optional[str] = None


def _build_config(
    thread_id: str,
    llm_provider: Optional[str] = None,
    llm_model: Optional[str] = None,
    llm_api_key: Optional[str] = None,
    llm_base_url: Optional[str] = None,
    jobs_provider: Optional[str] = None,
) -> dict[str, Any]:
    cfg: dict[str, Any] = {"thread_id": thread_id}
    if llm_provider and llm_provider.strip():
        cfg["llm_provider"] = llm_provider.strip()
    if llm_model and llm_model.strip():
        cfg["llm_model"] = llm_model.strip()
    if llm_api_key and llm_api_key.strip():
        cfg["llm_api_key"] = llm_api_key.strip()
    if llm_base_url and llm_base_url.strip():
        cfg["llm_base_url"] = llm_base_url.strip()
    if jobs_provider and jobs_provider.strip():
        cfg["jobs_provider"] = jobs_provider.strip().lower()
    return {"configurable": cfg}


def _sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


def _stream_graph(
    input_or_cmd: Any,
    config: dict[str, Any],
    thread_id: str,
):
    graph = get_graph()
    t_start = time.perf_counter()
    last_t = t_start
    interrupted = False

    yield _sse("run_started", {"thread_id": thread_id})
    try:
        for chunk in graph.stream(input_or_cmd, config=config, stream_mode="updates"):
            now = time.perf_counter()
            elapsed_ms = round((now - last_t) * 1000)
            last_t = now

            if "__interrupt__" in chunk:
                interrupted = True
                intr = chunk["__interrupt__"]
                payload = intr[0].value if hasattr(intr[0], "value") else intr[0]
                yield _sse(
                    "interrupt",
                    {
                        "thread_id": thread_id,
                        "payload": payload,
                        "elapsed_ms": elapsed_ms,
                    },
                )
                break

            for node_name, update in chunk.items():
                upd = update if isinstance(update, dict) else {}
                postings = upd.get("postings")
                yield _sse(
                    "node_update",
                    {
                        "thread_id": thread_id,
                        "node": node_name,
                        "elapsed_ms": elapsed_ms,
                        "trace": upd.get("execution_trace") or [],
                        "errors": upd.get("errors") or [],
                        "postings_count": len(postings) if isinstance(postings, list) else None,
                    },
                )

        if not interrupted:
            state = graph.get_state(config).values or {}
            payload = {
                "thread_id": thread_id,
                "total_ms": round((time.perf_counter() - t_start) * 1000),
                "role": state.get("role"),
                "location": state.get("location"),
                "currency": state.get("currency"),
                "brief_json": state.get("brief_json"),
                "brief_markdown": state.get("brief_markdown"),
                "analytics_summary": state.get("analytics_summary"),
                "execution_trace": state.get("execution_trace") or [],
                "errors": state.get("errors") or [],
            }
            if payload.get("brief_json"):
                _save_run(payload)
            yield _sse("complete", payload)
    except Exception as exc:  # noqa: BLE001
        yield _sse("error", {"thread_id": thread_id, "message": str(exc)})


@app.get("/api/config")
def get_config() -> dict[str, Any]:
    load_dotenv(override=True)
    return {
        "providers": list(SUPPORTED_PROVIDERS),
        "default_models": DEFAULT_MODELS,
        "env_provider": os.getenv("LLM_PROVIDER", "gemini").strip().lower(),
        "env_model": os.getenv("LLM_MODEL", "").strip(),
        "jobs_providers": ["auto", "all", "adzuna", "jsearch", "remotive"],
        "env_jobs_provider": os.getenv("JOBS_API_PROVIDER", "auto").strip().lower(),
    }


@app.get("/api/runs")
def list_recent_runs() -> list[dict[str, Any]]:
    with _runs_conn() as conn:
        rows = conn.execute(
            """
            SELECT thread_id, role, location, currency, postings_count, rating, created_at
            FROM runs
            ORDER BY created_at DESC
            LIMIT 15
            """
        ).fetchall()
    return [
        {
            "thread_id": r[0],
            "role": r[1],
            "location": r[2],
            "currency": r[3],
            "postings_count": r[4],
            "rating": r[5],
            "created_at": r[6],
        }
        for r in rows
    ]


@app.get("/api/runs/{thread_id}")
def get_recent_run(thread_id: str) -> dict[str, Any]:
    with _runs_conn() as conn:
        row = conn.execute(
            "SELECT payload_json FROM runs WHERE thread_id = ?",
            (thread_id,),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Run not found")
    return json.loads(row[0])


@app.delete("/api/runs/{thread_id}")
def delete_recent_run(thread_id: str) -> dict[str, bool]:
    with _runs_conn() as conn:
        cur = conn.execute("DELETE FROM runs WHERE thread_id = ?", (thread_id,))
        conn.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Run not found")
    return {"deleted": True}


@app.post("/api/scout/start")
def start_scout(req: StartScoutRequest) -> StreamingResponse:
    if not req.raw_request or not req.raw_request.strip():
        raise HTTPException(status_code=400, detail="raw_request must not be empty")
    thread_id = str(uuid.uuid4())
    cfg = _build_config(
        thread_id,
        llm_provider=req.llm_provider,
        llm_model=req.llm_model,
        llm_api_key=req.llm_api_key,
        llm_base_url=req.llm_base_url,
        jobs_provider=req.jobs_provider,
    )
    initial_state = {
        "user_id": req.user_id,
        "raw_request": req.raw_request.strip(),
        "draft_jd": req.draft_jd.strip() if req.draft_jd else None,
        "currency": req.currency,
        "date_days": max(1, min(90, req.date_days)),
        "skip_plan_review": req.skip_plan_review,
    }
    return StreamingResponse(
        _stream_graph(initial_state, cfg, thread_id),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/scout/resume")
def resume_scout(req: ResumeScoutRequest) -> StreamingResponse:
    cfg = _build_config(
        req.thread_id,
        llm_provider=req.llm_provider,
        llm_model=req.llm_model,
        llm_api_key=req.llm_api_key,
        llm_base_url=req.llm_base_url,
        jobs_provider=req.jobs_provider,
    )
    return StreamingResponse(
        _stream_graph(Command(resume=req.resume_value), cfg, req.thread_id),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


_DIST_DIR = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if _DIST_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(_DIST_DIR), html=True), name="frontend")
