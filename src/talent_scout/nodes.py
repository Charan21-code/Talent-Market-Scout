"""LangGraph node implementations and conditional routing functions."""

import json
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_core.runnables import RunnableConfig
from langgraph.store.base import BaseStore
from langgraph.types import Send, interrupt

from talent_scout.analytics import compute_analytics
from talent_scout.llm import get_llm, invoke_structured_with_retry
from talent_scout.schemas import (
    BatchExtraction,
    ClarificationCheck,
    MarketBrief,
    SearchPlan,
)
from talent_scout.state import ScoutState
from talent_scout.tools import COUNTRY_DEFAULT_CURRENCY, dedupe_postings, search_jobs

MIN_ENOUGH_POSTINGS = 15
MAX_RETRIES = 2
BATCH_SIZE = 40


def _resolve_llm(config: RunnableConfig) -> Any:
    """Resolve an LLM instance from configurable overrides or environment."""
    cfg = (config or {}).get("configurable", {})
    if cfg.get("llm") is not None:
        return cfg["llm"]
    return get_llm(
        provider=cfg.get("llm_provider"),
        model=cfg.get("llm_model"),
        api_key=cfg.get("llm_api_key"),
        base_url=cfg.get("llm_base_url"),
    )


def intake_and_load_prefs(
    state: ScoutState,
    config: RunnableConfig,
    *,
    store: BaseStore,
) -> dict[str, Any]:
    """Step 1: Parse hiring request, load user prefs from Store, and check clarity."""
    user_id = state.get("user_id") or "default_user"
    prefs_item = store.get(("prefs", user_id), "defaults")
    saved_prefs = prefs_item.value if prefs_item else {}

    llm = _resolve_llm(config)
    raw_request = state.get("raw_request", "").strip()

    prompt = [
        SystemMessage(
            content=(
                "You are a Talent Market Scout intake assistant for Joveo. "
                "Evaluate if the hiring request has both a specific job role AND a specific location. "
                "Examples of AMBIGUOUS requests: 'Engineer, Texas' (engineer type unclear; Texas is a whole state), "
                "'Developer' (missing location & stack), 'Manager in US' (too broad). "
                "Examples of CLEAR requests: 'Data Analyst, Bangalore', 'Senior Python Backend Engineer, Austin TX', "
                "'Registered Nurse, London UK'. "
                "If ambiguous, set is_clear=False and write 1-3 concise, targeted clarifying questions. "
                "If clear, set is_clear=True and leave questions empty."
            )
        ),
        HumanMessage(content=f"Hiring request: {raw_request}"),
    ]

    check = invoke_structured_with_retry(llm, ClarificationCheck, prompt)

    currency = (
        check.currency
        or state.get("currency")
        or saved_prefs.get("currency")
        or "USD"
    ).upper()

    # Persist user currency preference in LangGraph Store for future runs
    if check.currency or state.get("currency"):
        store.put(
            ("prefs", user_id),
            "defaults",
            {**saved_prefs, "currency": currency},
        )

    trace_msg = (
        f"Intake: role='{check.role}', location='{check.location}', "
        f"clear={check.is_clear}, currency={currency}"
    )

    return {
        "user_id": user_id,
        "role": check.role,
        "location": check.location,
        "seniority": check.seniority or state.get("seniority"),
        "remote_preference": check.remote_preference or state.get("remote_preference"),
        "currency": currency,
        "target_count": state.get("target_count") or saved_prefs.get("target_count", 50),
        "request_clear": check.is_clear,
        "clarifying_questions": check.questions[:3],
        "clarification_answers": state.get("clarification_answers") or {},
        "retry_count": 0,
        "postings": [],
        "execution_trace": [trace_msg],
    }


def route_after_intake(state: ScoutState) -> str:
    """Conditional edge #1: clarify_user if ambiguous, otherwise plan_search."""
    return "plan_search" if state.get("request_clear") else "clarify_user"


def clarify_user(state: ScoutState, config: RunnableConfig) -> dict[str, Any]:
    """Step 2 (HITL Pause #1): Interrupt and resume with the user's answers."""
    questions = state.get("clarifying_questions") or [
        "Could you specify the exact role specialization and target city?"
    ]
    answers = interrupt(
        {
            "type": "clarification",
            "questions": questions,
            "current_role": state.get("role", ""),
            "current_location": state.get("location", ""),
        }
    )

    # Normalize answers into dict[str, str]
    if isinstance(answers, dict):
        answers_dict = {str(k): str(v) for k, v in answers.items()}
    else:
        answers_dict = {"response": str(answers)}

    # Refine role & location with the user's clarification
    llm = _resolve_llm(config)
    prompt = [
        SystemMessage(
            content=(
                "Update the hiring parameters using the user's clarifying answers. "
                "Set is_clear=True unless the answers are still completely unusable."
            )
        ),
        HumanMessage(
            content=(
                f"Original request: {state.get('raw_request')}\n"
                f"Questions asked: {questions}\n"
                f"User answers: {json.dumps(answers_dict)}"
            )
        ),
    ]
    refined = invoke_structured_with_retry(llm, ClarificationCheck, prompt)

    return {
        "role": refined.role or state.get("role", ""),
        "location": refined.location or state.get("location", ""),
        "seniority": refined.seniority or state.get("seniority"),
        "remote_preference": refined.remote_preference or state.get("remote_preference"),
        "currency": (refined.currency or state.get("currency", "USD")).upper(),
        "request_clear": True,
        "clarification_answers": answers_dict,
        "execution_trace": [
            f"Clarified via HITL: role='{refined.role}', location='{refined.location}'"
        ],
    }


def plan_search(state: ScoutState, config: RunnableConfig) -> dict[str, Any]:
    """Step 3a: Draft a structured search plan (title variants, geo, country code, dates)."""
    llm = _resolve_llm(config)
    prompt = [
        SystemMessage(
            content=(
                "Create a job search plan for the Adzuna Jobs API. "
                "Provide 2-4 realistic title variants, the target city/region, "
                "the 2-letter Adzuna country_code (e.g. 'us', 'in', 'gb', 'ca', 'au'), "
                "date_days (default 30), and target_count (default 50)."
            )
        ),
        HumanMessage(
            content=(
                f"Role: {state.get('role')}\n"
                f"Location: {state.get('location')}\n"
                f"Seniority: {state.get('seniority') or 'Any'}\n"
                f"Remote preference: {state.get('remote_preference') or 'Any'}\n"
                f"Target count: {state.get('target_count', 50)}"
            )
        ),
    ]
    plan = invoke_structured_with_retry(llm, SearchPlan, prompt)
    plan_dict = plan.model_dump()

    # Align currency with country if user didn't explicitly override
    default_ccy = COUNTRY_DEFAULT_CURRENCY.get(plan.country_code.lower(), "USD")
    currency = state.get("currency") or default_ccy

    return {
        "search_plan": plan_dict,
        "currency": currency,
        "execution_trace": [
            f"Planned search: titles={plan.title_variants}, location='{plan.location}' ({plan.country_code})"
        ],
    }


def review_plan(state: ScoutState) -> dict[str, Any]:
    """Optional HITL Pause #2: Let the user approve or edit the search plan before fetching."""
    if state.get("skip_plan_review", True):
        return {"execution_trace": ["Search plan auto-approved (skip_plan_review=True)"]}

    plan = dict(state.get("search_plan") or {})
    edited = interrupt({"type": "plan_review", "search_plan": plan})

    if isinstance(edited, dict):
        plan.update({k: v for k, v in edited.items() if v is not None})

    return {
        "search_plan": plan,
        "execution_trace": [f"Search plan reviewed by user: titles={plan.get('title_variants')}"],
    }


def fetch_postings(state: ScoutState, config: RunnableConfig) -> dict[str, Any]:
    """Step 3b: Use tool calling (@tool search_jobs) to fetch and deduplicate postings."""
    plan = state.get("search_plan") or {}
    title_variants = plan.get("title_variants") or [state.get("role", "")]
    location = plan.get("location") or state.get("location", "")
    country_code = plan.get("country_code", "us")
    date_days = int(plan.get("date_days", 30))

    llm = _resolve_llm(config)
    llm_with_tools = llm.bind_tools([search_jobs])

    messages = [
        SystemMessage(
            content=(
                "You have access to the `search_jobs` tool. Call `search_jobs` to gather real postings "
                "for the planned title variants and location. Make 1 to 3 targeted tool calls."
            )
        ),
        HumanMessage(
            content=(
                f"Execute this search plan:\n"
                f"- Title variants: {title_variants[:3]}\n"
                f"- Location: {location}\n"
                f"- Country code: {country_code}\n"
                f"- Max days old: {date_days}\n"
                f"- Results per page: 50"
            )
        ),
    ]

    ai_msg = llm_with_tools.invoke(messages)
    tool_calls = getattr(ai_msg, "tool_calls", None) or []

    # Fallback if the model didn't emit tool calls
    if not tool_calls:
        tool_calls = [
            {
                "name": "search_jobs",
                "args": {
                    "query": title_variants[0],
                    "location": location,
                    "country_code": country_code,
                    "max_days_old": date_days,
                    "page": 1,
                    "results_per_page": 50,
                },
            }
        ]

    gathered: list[dict[str, Any]] = list(state.get("postings") or [])
    new_errors: list[str] = []

    for tc in tool_calls[:4]:
        args = tc.get("args", {})
        result = search_jobs.invoke(args)
        if isinstance(result, dict):
            if not result.get("ok") and result.get("error"):
                new_errors.append(result["error"])
            gathered.extend(result.get("postings") or [])

    before_dedupe = len(gathered)
    deduped = dedupe_postings(gathered)

    return {
        "postings": deduped,
        "errors": new_errors,
        "execution_trace": [
            f"Fetched postings (retry={state.get('retry_count', 0)}): "
            f"{before_dedupe} raw -> {len(deduped)} unique"
        ],
    }


def route_after_fetch(state: ScoutState) -> str:
    """Conditional edge #2: broaden_search if too few postings & retries < 2; else analyse."""
    count = len(state.get("postings") or [])
    retries = int(state.get("retry_count", 0))
    if count < MIN_ENOUGH_POSTINGS and retries < MAX_RETRIES:
        return "broaden_search"
    return "fan_out"


def broaden_search(state: ScoutState) -> dict[str, Any]:
    """Relax title variants, date window, or geography before retrying fetch_postings."""
    retries = int(state.get("retry_count", 0)) + 1
    plan = dict(state.get("search_plan") or {})
    role = state.get("role", "")

    # Widen date window
    plan["date_days"] = min(int(plan.get("date_days", 30)) + 30, 90)

    # Broaden titles by stripping seniority qualifiers
    simplified_role = role
    for prefix in ("Senior ", "Lead ", "Principal ", "Staff ", "Junior ", "Entry "):
        if simplified_role.lower().startswith(prefix.lower()):
            simplified_role = simplified_role[len(prefix):]
    variants = list(plan.get("title_variants") or [])
    if simplified_role and simplified_role not in variants:
        variants.insert(0, simplified_role)
    plan["title_variants"] = variants[:4]

    # On second retry, broaden location (e.g., "Austin, TX" -> "TX" or country-wide)
    if retries >= 2 and "," in str(plan.get("location", "")):
        plan["location"] = str(plan["location"]).split(",")[-1].strip()

    return {
        "search_plan": plan,
        "retry_count": retries,
        "execution_trace": [
            f"Broadened search (retry {retries}/{MAX_RETRIES}): "
            f"titles={plan['title_variants']}, location='{plan.get('location')}', days={plan['date_days']}"
        ],
    }


def fan_out_batches(state: ScoutState) -> list[Send] | str:
    """Dispatch parallel Send() tasks over posting chunks (supports >200 postings)."""
    postings = state.get("postings") or []
    if not postings:
        return "aggregate_and_compute"

    sends: list[Send] = []
    for i in range(0, len(postings), BATCH_SIZE):
        chunk = postings[i : i + BATCH_SIZE]
        sends.append(
            Send(
                "extract_batch",
                {
                    "batch": chunk,
                    "batch_idx": i // BATCH_SIZE,
                },
            )
        )
    return sends


def extract_batch(batch_state: dict[str, Any], config: RunnableConfig) -> dict[str, Any]:
    """Parallel worker node: extract skills, seniority, work mode, and text salaries."""
    chunk: list[dict[str, Any]] = batch_state.get("batch") or []
    batch_idx: int = batch_state.get("batch_idx", 0)
    if not chunk:
        return {"extracted_records": []}

    llm = _resolve_llm(config)
    compact_items = [
        {
            "posting_id": str(p.get("id", "")),
            "title": p.get("title", ""),
            "description": (p.get("description") or "")[:900],
        }
        for p in chunk
    ]

    prompt = [
        SystemMessage(
            content=(
                "Extract structured attributes for each job posting. "
                "For `skills`, list canonical technical/domain skills mentioned (e.g., 'Python', 'SQL', 'PostgreSQL', 'AWS'). "
                "Only extract `salary_min_annual` / `salary_max_annual` if explicitly stated in the text."
            )
        ),
        HumanMessage(content=f"Postings batch:\n{json.dumps(compact_items)}"),
    ]

    try:
        extraction = invoke_structured_with_retry(llm, BatchExtraction, prompt)
        records = [r.model_dump() for r in extraction.records]
    except Exception as exc:  # noqa: BLE001
        return {
            "extracted_records": [],
            "errors": [f"Batch {batch_idx} extraction error: {exc}"],
        }

    return {
        "extracted_records": records,
        "execution_trace": [f"Analysed batch {batch_idx + 1} ({len(chunk)} postings)"],
    }


def aggregate_and_compute(state: ScoutState) -> dict[str, Any]:
    """Step 4b: Compute deterministic Python market metrics and optional JD gap check."""
    postings = state.get("postings") or []
    extracted = state.get("extracted_records") or []
    currency = state.get("currency", "USD")
    draft_jd = state.get("draft_jd")

    summary = compute_analytics(
        postings=postings,
        extracted_records=extracted,
        target_currency=currency,
        draft_jd=draft_jd,
    )

    return {
        "analytics_summary": summary,
        "execution_trace": [
            f"Aggregated deterministic stats: {summary['total_postings']} postings, "
            f"{summary['compensation']['disclosed_count']} with salary"
        ],
    }


def _render_markdown(brief: MarketBrief, role: str, location: str) -> str:
    """Render a clean, client-ready Markdown brief from the structured MarketBrief."""
    lines = [
        f"# Talent Market Brief: {role} — {location}",
        "",
        f"**Hiring Outlook:** `{brief.hiring_outlook.rating}` — {brief.hiring_outlook.reason}",
        "",
        "## Executive Summary",
        brief.summary,
        "",
        "## Key Market Insights",
    ]
    for ins in brief.insights:
        ev = ", ".join(ins.evidence_ids[:5]) if ins.evidence_ids else "N/A"
        lines.append(
            f"- **[{ins.confidence} Confidence | {ins.posting_count} postings]** {ins.finding} "
            f"*(Evidence IDs: {ev})*"
        )

    lines.extend(
        [
            "",
            "## Recommendations",
            f"- **Suggested Job Title:** {brief.recommendations.suggested_title}",
            f"- **Recommended Salary Band:** {brief.recommendations.salary_band}",
            f"- **Top Skills to Lead With:** {', '.join(brief.recommendations.top_skills)}",
            "",
            "## Joveo Campaign & JD Strategy",
            f"- **Pay Transparency Edge:** {brief.campaign_strategy.pay_transparency_note}",
            f"- **Title Optimization:** {brief.campaign_strategy.title_optimization}",
            f"- **Ad Bidding & Targeting Posture:** {brief.campaign_strategy.ad_posture}",
        ]
    )
    if brief.campaign_strategy.jd_gap_summary:
        lines.append(f"- **Draft JD Gap Check:** {brief.campaign_strategy.jd_gap_summary}")

    lines.extend(
        [
            "",
            "## Run Notes",
            f"- **Postings Analysed:** {brief.run_notes.postings_analysed}",
            f"- **Broadening Retries Used:** {brief.run_notes.retries_used}",
            f"- **Clarifying Questions Asked:** {len(brief.run_notes.questions_asked)}",
        ]
    )
    if brief.run_notes.questions_asked:
        for i, q in enumerate(brief.run_notes.questions_asked, 1):
            lines.append(f"  {i}. {q}")
    if brief.run_notes.answers_given:
        lines.append(f"- **User Answers:** {json.dumps(brief.run_notes.answers_given)}")
    if brief.run_notes.assumptions:
        lines.append("- **Assumptions & Caveats:**")
        for a in brief.run_notes.assumptions:
            lines.append(f"  - {a}")

    return "\n".join(lines)


def write_brief(state: ScoutState, config: RunnableConfig) -> dict[str, Any]:
    """Step 5: Generate the final structured MarketBrief (JSON + Markdown)."""
    llm = _resolve_llm(config)
    analytics = state.get("analytics_summary") or {}
    # Omit bulky lookup table from LLM prompt to keep context lean
    analytics_for_llm = {k: v for k, v in analytics.items() if k != "posting_lookup"}

    prompt = [
        SystemMessage(
            content=(
                "You are a senior Customer Success strategist at Joveo writing an evidence-backed "
                "Talent Market Brief for a client. "
                "RULES:\n"
                "1. Every number MUST come strictly from the deterministic `analytics_summary` provided.\n"
                "2. Confidence thresholds: High (>=25 postings), Medium (10-24 postings), Low (<10 postings).\n"
                "3. Attach the exact `evidence_ids` from the analytics data to each insight.\n"
                "4. If postings_analysed is very low (<15) or salary disclosure is low, state it honestly in assumptions.\n"
                "5. Make the Campaign Strategy actionable for programmatic job advertising."
            )
        ),
        HumanMessage(
            content=(
                f"Role: {state.get('role')}\n"
                f"Location: {state.get('location')}\n"
                f"Questions asked: {state.get('clarifying_questions', [])}\n"
                f"Answers given: {state.get('clarification_answers', {})}\n"
                f"Retries used: {state.get('retry_count', 0)}\n"
                f"API/Batch errors: {state.get('errors', [])}\n"
                f"Deterministic analytics:\n{json.dumps(analytics_for_llm, indent=2)}"
            )
        ),
    ]

    brief = invoke_structured_with_retry(llm, MarketBrief, prompt)
    md = _render_markdown(
        brief,
        role=state.get("role", "Unknown Role"),
        location=state.get("location", "Unknown Location"),
    )

    return {
        "brief_json": brief.model_dump(),
        "brief_markdown": md,
        "execution_trace": ["Generated structured Market Brief (JSON + Markdown)"],
    }
