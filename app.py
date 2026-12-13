"""Streamlit UI for the Joveo Talent Market Scout Agent."""

import json
import os
import sys
from pathlib import Path
import uuid

from langgraph.types import Command
import streamlit as st

# Ensure src/ is importable when running `streamlit run app.py` directly
ROOT_DIR = Path(__file__).resolve().parent
SRC_DIR = ROOT_DIR / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from talent_scout.analytics import format_currency_value  # noqa: E402
from talent_scout.graph import build_graph  # noqa: E402
from talent_scout.llm import DEFAULT_MODELS, SUPPORTED_PROVIDERS  # noqa: E402

st.set_page_config(
    page_title="Talent Market Scout Agent | Joveo",
    page_icon=":material/travel_explore:",
    layout="wide",
)


@st.cache_resource
def get_compiled_graph():
    """Persist MemorySaver checkpointer and InMemoryStore across Streamlit reruns."""
    return build_graph()


def _init_session() -> None:
    st.session_state.setdefault("thread_id", str(uuid.uuid4()))
    st.session_state.setdefault("graph_result", None)
    st.session_state.setdefault("user_id", "csm_demo_user")


_init_session()
graph = get_compiled_graph()

# --- Sidebar: Global Settings & Provider Configuration ---
with st.sidebar:
    st.header(":material/tune: Agent Configuration")

    from dotenv import load_dotenv

    load_dotenv(override=True)
    env_provider = os.getenv("LLM_PROVIDER", "gemini").strip().lower()
    default_idx = (
        list(SUPPORTED_PROVIDERS).index(env_provider)
        if env_provider in SUPPORTED_PROVIDERS
        else 0
    )
    provider = st.selectbox(
        "LLM Provider",
        options=list(SUPPORTED_PROVIDERS),
        index=default_idx,
        help="Defaults to LLM_PROVIDER in .env.",
    )
    env_model = os.getenv("LLM_MODEL", "").strip()
    default_model = (
        env_model if (provider == env_provider and env_model) else DEFAULT_MODELS.get(provider, "")
    )
    model_override = st.text_input(
        "LLM Model",
        value=default_model,
        help="Model name for the selected provider (defaults to .env or provider default).",
    )
    api_key_override = st.text_input(
        "API Key (optional if set in .env)",
        type="password",
        value="",
    )
    base_url_override = ""
    if provider in {"ollama", "openai_compatible"}:
        default_url = (
            "http://localhost:11434"
            if provider == "ollama"
            else "http://localhost:1234/v1"
        )
        base_url_override = st.text_input("Local Base URL", value=default_url)

    st.divider()
    st.subheader(":material/settings: Run Options")
    default_currency = st.selectbox(
        "Preferred Currency (saved in Store)",
        options=["USD", "INR", "GBP", "EUR", "CAD", "AUD"],
        index=0,
    )
    review_plan_toggle = st.toggle(
        "Pause to review Search Plan (HITL #2)",
        value=False,
        help="Enable to inspect/edit title variants before calling the Jobs API.",
    )

    if st.button("New Scout Session", icon=":material/refresh:", width="stretch"):
        st.session_state.thread_id = str(uuid.uuid4())
        st.session_state.graph_result = None
        st.rerun()

    st.caption("Built with LangGraph, LangChain & Adzuna API")


def _build_run_config() -> dict:
    cfg: dict = {"thread_id": st.session_state.thread_id}
    if provider:
        cfg["llm_provider"] = provider
    if model_override.strip():
        cfg["llm_model"] = model_override.strip()
    if api_key_override.strip():
        cfg["llm_api_key"] = api_key_override.strip()
    if base_url_override.strip():
        cfg["llm_base_url"] = base_url_override.strip()
    return {"configurable": cfg}


# --- Main Header ---
st.title(":material/travel_explore: Talent Market Scout Agent")
st.caption(
    "Turn a hiring request into an evidence-backed talent market brief with "
    "human-in-the-loop clarification, parallel LangGraph batching, and Joveo campaign strategy."
)

# --- Input Form ---
with st.container(border=True):
    col_req, col_jd = st.columns([1.2, 1], gap="medium")
    with col_req:
        hiring_request = st.text_input(
            "Hiring Request",
            placeholder="e.g., 'Data Analyst, Bangalore' or 'Engineer, Texas'",
        )
    with col_jd:
        draft_jd = st.text_area(
            "Optional: Paste Existing Draft JD (for Gap Check)",
            height=80,
            placeholder="Leave blank if you don't have a draft JD yet...",
        )

    run_clicked = st.button(
        "Scout Talent Market",
        type="primary",
        icon=":material/play_arrow:",
        disabled=not hiring_request.strip(),
    )

if run_clicked:
    st.session_state.thread_id = str(uuid.uuid4())
    initial_state = {
        "user_id": st.session_state.user_id,
        "raw_request": hiring_request.strip(),
        "draft_jd": draft_jd.strip() or None,
        "currency": default_currency,
        "skip_plan_review": not review_plan_toggle,
    }
    with st.spinner("Running LangGraph Scout Agent..."):
        try:
            st.session_state.graph_result = graph.invoke(
                initial_state, config=_build_run_config()
            )
        except Exception as exc:  # noqa: BLE001
            st.error(f"Agent execution failed: {exc}")

result = st.session_state.graph_result

# --- Handle LangGraph Interrupts (HITL Pauses) ---
if result and result.get("__interrupt__"):
    interrupts = result["__interrupt__"]
    payload = interrupts[0].value if hasattr(interrupts[0], "value") else interrupts[0]
    ptype = payload.get("type") if isinstance(payload, dict) else "unknown"

    with st.container(border=True):
        if ptype == "clarification":
            st.warning(
                "### :material/pause_circle: Human-in-the-Loop Pause: Clarification Needed\n"
                "The request is ambiguous. Answer the questions below to resume the graph."
            )
            questions = payload.get("questions", [])
            answers: dict[str, str] = {}
            with st.form("clarify_form"):
                for idx, q in enumerate(questions):
                    answers[q] = st.text_input(f"{idx + 1}. {q}", key=f"q_{idx}")
                submitted = st.form_submit_button("Resume Agent", type="primary")
            if submitted:
                with st.spinner("Resuming graph with your answers..."):
                    try:
                        st.session_state.graph_result = graph.invoke(
                            Command(resume=answers), config=_build_run_config()
                        )
                        st.rerun()
                    except Exception as exc:  # noqa: BLE001
                        st.error(f"Agent execution failed: {exc}")

        elif ptype == "plan_review":
            st.info(
                "### :material/edit_note: Human-in-the-Loop Pause: Review Search Plan\n"
                "Approve or adjust the search parameters before querying the Jobs API."
            )
            plan = payload.get("search_plan", {})
            with st.form("plan_review_form"):
                titles_str = st.text_input(
                    "Title Variants (comma-separated)",
                    value=", ".join(plan.get("title_variants", [])),
                )
                loc_str = st.text_input("Location", value=plan.get("location", ""))
                days_val = st.number_input(
                    "Lookback Days",
                    min_value=1,
                    max_value=90,
                    value=int(plan.get("date_days", 30)),
                )
                approved = st.form_submit_button("Approve & Fetch Postings", type="primary")
            if approved:
                edited_plan = {
                    "title_variants": [t.strip() for t in titles_str.split(",") if t.strip()],
                    "location": loc_str.strip(),
                    "date_days": int(days_val),
                }
                with st.spinner("Fetching postings & analysing market..."):
                    try:
                        st.session_state.graph_result = graph.invoke(
                            Command(resume=edited_plan), config=_build_run_config()
                        )
                        st.rerun()
                    except Exception as exc:  # noqa: BLE001
                        st.error(f"Agent execution failed: {exc}")

# --- Render Final Output ---
elif result and result.get("brief_json"):
    brief = result["brief_json"]
    analytics = result.get("analytics_summary") or {}
    lookup = analytics.get("posting_lookup") or {}
    comp = analytics.get("compensation") or {}

    # Top KPI Row
    k1, k2, k3, k4 = st.columns(4)
    k1.metric("Postings Analysed", analytics.get("total_postings", 0))
    med = comp.get("median")
    ccy = comp.get("currency", "USD")
    k2.metric("Median Annual Pay", format_currency_value(med, ccy) if med else "Not disclosed")
    k3.metric("Pay Disclosure Rate", f"{comp.get('disclosure_rate_pct', 0)}%")
    k4.metric("Hiring Outlook", brief.get("hiring_outlook", {}).get("rating", "N/A"))

    tab_brief, tab_evidence, tab_trace, tab_raw = st.tabs(
        ["Market Brief", "Evidence & Postings", "Execution Trace", "JSON Export"]
    )

    with tab_brief:
        st.markdown(result.get("brief_markdown", ""))
        dl1, dl2 = st.columns(2)
        dl1.download_button(
            "Download Markdown Brief",
            data=result.get("brief_markdown", ""),
            file_name="market_brief.md",
            mime="text/markdown",
            width="stretch",
        )
        dl2.download_button(
            "Download JSON Brief",
            data=json.dumps(brief, indent=2),
            file_name="market_brief.json",
            mime="application/json",
            width="stretch",
        )

    with tab_evidence:
        st.subheader("Traceable Evidence Behind Every Insight")
        for idx, ins in enumerate(brief.get("insights", []), 1):
            label = (
                f"{idx}. [{ins['confidence']} | {ins['posting_count']} postings] "
                f"{ins['finding']}"
            )
            with st.expander(label):
                ev_ids = ins.get("evidence_ids") or []
                if not ev_ids:
                    st.caption("No specific posting IDs attached.")
                for pid in ev_ids:
                    meta = lookup.get(str(pid), {})
                    title = meta.get("title", "Posting")
                    company = meta.get("company", "Unknown")
                    url = meta.get("url", "")
                    if url:
                        st.markdown(f"- **{title}** at {company} (`{pid}`) — [View Posting]({url})")
                    else:
                        st.markdown(f"- **{title}** at {company} (`{pid}`)")

    with tab_trace:
        st.subheader("LangGraph Node Execution Timeline")
        for step in result.get("execution_trace", []):
            st.markdown(f"- :material/check_circle: {step}")
        if result.get("errors"):
            st.subheader("Warnings / API Errors")
            for err in result["errors"]:
                st.warning(err)

    with tab_raw:
        st.json(brief)
