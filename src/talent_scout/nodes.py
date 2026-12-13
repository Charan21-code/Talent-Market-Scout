"""LangGraph node implementations and conditional routing functions."""

import json
import re
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_core.runnables import RunnableConfig
from langgraph.store.base import BaseStore
from langgraph.types import Send, interrupt

from talent_scout.analytics import compute_analytics, extract_posting_deterministic
from talent_scout.llm import get_llm, invoke_structured_with_retry
from talent_scout.schemas import (
    CampaignStrategy,
    ClarificationCheck,
    EvidenceInsight,
    HiringOutlook,
    MarketBrief,
    Recommendations,
    RunNotes,
    SearchPlan,
)
from talent_scout.state import ScoutState
from talent_scout.tools import COUNTRY_DEFAULT_CURRENCY, dedupe_postings, search_jobs

MIN_ENOUGH_POSTINGS = 15
MAX_RETRIES = 2
BATCH_SIZE = 8


def _compact_description(desc: str, head_chars: int = 200) -> str:
    """Keep opening summary plus any salary/compensation snippet found later in the JD."""
    text = desc or ""
    if len(text) <= head_chars:
        return text
    head = text[:head_chars]
    tail = text[head_chars:]
    m = re.search(r"(salary|ctc|lpa|compensation|per\s+annum|₹|\$)", tail, re.IGNORECASE)
    if not m:
        return head
    start = max(0, m.start() - 30)
    end = min(len(tail), m.start() + 90)
    return f"{head} ... {tail[start:end]}"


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
                "You are a disciplined Talent Market Scout intake analyst for Joveo. "
                "Evaluate the hiring request across THREE required dimensions:\n"
                "1. ROLE / SPECIALIZATION: Must be a specific role (e.g. 'Data Analyst', 'Python Backend Engineer'). "
                "Generic terms like 'Engineer' or 'Developer' are AMBIGUOUS.\n"
                "2. LOCATION: Must be a specific city or metro area (e.g. 'Bangalore', 'Austin, TX', 'Remote US'). "
                "Missing location or broad states/countries like 'Texas' or 'India' alone are AMBIGUOUS.\n"
                "3. ROLE LEVEL / SENIORITY: Must specify experience level (e.g. 'Fresher / Entry-level', 'Junior', "
                "'Mid-level', 'Senior', 'Staff / Lead'). If no level is mentioned, it is MISSING.\n\n"
                "RULES:\n"
                "- If ANY of the 3 dimensions is missing or ambiguous, set is_clear=False and generate 1-3 crisp, "
                "non-overlapping clarifying questions (AT MOST ONE question per missing dimension).\n"
                "- Whenever role level/seniority is not explicitly stated, ALWAYS include a concise question asking "
                "for the target role level (e.g., 'What role level are you targeting (e.g., Fresher/Entry, Mid-level, Senior, or Lead)?').\n"
                "- NEVER ask two questions about the same dimension, and NEVER re-ask details already provided.\n"
                "- Examples:\n"
                "  * 'Data Analyst, Bangalore' -> is_clear=False, questions=['What role level are you targeting (e.g., Fresher/Entry, Mid-level, Senior, or Lead)?']\n"
                "  * 'Engineer, Texas' -> is_clear=False, questions=['Which engineering specialization are you hiring for (e.g., Software, Data, Mechanical)?', 'Which city in Texas (e.g., Austin, Dallas, Houston)?', 'What role level are you targeting (e.g., Fresher/Entry, Mid-level, Senior, or Lead)?']\n"
                "  * 'Senior Data Analyst, Bangalore' -> is_clear=True, seniority='Senior', questions=[]\n"
                "- When is_clear=True, also populate `title_variants` (2-4 realistic variants matching the seniority), "
                "`country_code` (2-letter ISO code like 'us', 'in', 'gb'), and `expected_skills` (12-20 canonical "
                "technical/domain skills commonly required for this role)."
            )
        ),
        HumanMessage(content=f"Hiring request: {raw_request}"),
    ]

    check = invoke_structured_with_retry(llm, ClarificationCheck, prompt)

    # Deterministically enforce role-level check across all LLM providers
    seniority = (check.seniority or state.get("seniority") or "").strip() or None
    if not seniority:
        check.is_clear = False
        has_level_q = any(
            any(tok in q.lower() for tok in ("level", "seniority", "experience", "junior", "senior", "fresher"))
            for q in check.questions
        )
        if not has_level_q:
            check.questions.append(
                "What role level are you targeting (e.g., Fresher/Entry, Mid-level, Senior, or Lead)?"
            )

    currency = (
        check.currency
        or state.get("currency")
        or saved_prefs.get("currency")
        or ""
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

    target_count = state.get("target_count") or saved_prefs.get("target_count", 25)
    date_days = int(state.get("date_days") or 30)
    search_plan: dict[str, Any] | None = None
    if check.is_clear and check.title_variants:
        search_plan = {
            "title_variants": check.title_variants[:4],
            "location": check.location,
            "country_code": (check.country_code or "us").lower(),
            "date_days": date_days,
            "target_count": target_count,
            "rationale": "Planned during intake for clear request.",
            "expected_skills": check.expected_skills[:20],
        }

    return {
        "user_id": user_id,
        "role": check.role,
        "location": check.location,
        "seniority": check.seniority or state.get("seniority"),
        "remote_preference": check.remote_preference or state.get("remote_preference"),
        "currency": currency,
        "target_count": target_count,
        "search_plan": search_plan,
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
    questions = list(state.get("clarifying_questions") or [])
    if not questions:
        if not state.get("role"):
            questions.append("What specific job title or specialization are you hiring for?")
        if not state.get("location"):
            questions.append("Which target city or country is this role based in?")
        if not state.get("seniority"):
            questions.append(
                "What role level are you targeting (e.g., Fresher/Entry, Mid-level, Senior, or Lead)?"
            )
        if not questions:
            questions.append(
                f"Could you narrow down the specialization or target city for '{state.get('raw_request', '')}'?"
            )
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
    """Step 3a: Draft a structured search plan (reuses intake plan when already available)."""
    existing_plan = state.get("search_plan")
    if existing_plan and existing_plan.get("title_variants"):
        cc_code = str(existing_plan.get("country_code", "us")).lower()
        default_ccy = COUNTRY_DEFAULT_CURRENCY.get(cc_code, "USD")
        currency = state.get("currency") or default_ccy
        return {
            "search_plan": existing_plan,
            "currency": currency,
            "execution_trace": [
                f"Planned search: titles={existing_plan.get('title_variants')}, "
                f"location='{existing_plan.get('location')}' ({cc_code})"
            ],
        }

    llm = _resolve_llm(config)
    prompt = [
        SystemMessage(
            content=(
                "Create a job search plan for the Jobs Search API (Adzuna / JSearch / Remotive). "
                "Provide 2-4 realistic title variants, keep `location` strictly faithful to the user's Location "
                "(NEVER invent or substitute a city if the user only specified a country/state like 'India'), "
                "provide the 2-letter country_code (e.g. 'us', 'in', 'gb', 'ca', 'au'), "
                "date_days (default 30), target_count (default 25), and `expected_skills` (12-20 canonical "
                "technical/domain skills commonly required for this role)."
            )
        ),
        HumanMessage(
            content=(
                f"Role: {state.get('role')}\n"
                f"Location: {state.get('location')}\n"
                f"Seniority: {state.get('seniority') or 'Any'}\n"
                f"Remote preference: {state.get('remote_preference') or 'Any'}\n"
                f"Target count: {state.get('target_count', 25)}"
            )
        ),
    ]
    plan = invoke_structured_with_retry(llm, SearchPlan, prompt)
    plan_dict = plan.model_dump()
    if state.get("location"):
        plan_dict["location"] = state["location"]
    if state.get("date_days"):
        plan_dict["date_days"] = int(state["date_days"])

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
    edited = interrupt(
        {
            "type": "plan_review",
            "search_plan": plan,
            "seniority": state.get("seniority") or "",
        }
    )

    if isinstance(edited, dict):
        plan.update({k: v for k, v in edited.items() if v is not None and k != "seniority"})

    result: dict[str, Any] = {
        "search_plan": plan,
        "execution_trace": [f"Search plan reviewed by user: titles={plan.get('title_variants')}"],
    }
    if isinstance(edited, dict) and edited.get("location"):
        result["location"] = str(edited["location"]).strip()
    if isinstance(edited, dict) and "seniority" in edited:
        result["seniority"] = str(edited["seniority"] or "").strip() or None
    return result


def fetch_postings(state: ScoutState, config: RunnableConfig) -> dict[str, Any]:
    """Step 3b: Execute @tool search_jobs from the search plan and deduplicate postings."""
    plan = state.get("search_plan") or {}
    title_variants = plan.get("title_variants") or [state.get("role", "")]
    location = plan.get("location") or state.get("location", "")
    country_code = plan.get("country_code", "us")
    date_days = int(plan.get("date_days", 30))

    # Execute @tool search_jobs directly from the structured SearchPlan (avoids a redundant LLM roundtrip)
    tool_calls: list[dict[str, Any]] = [
        {
            "name": "search_jobs",
            "args": {
                "query": title_variants[0],
                "location": location,
                "country_code": country_code,
                "max_days_old": date_days,
                "page": 1,
                "results_per_page": 25,
            },
        }
    ]

    gathered: list[dict[str, Any]] = list(state.get("postings") or [])
    new_errors: list[str] = []

    jobs_provider = (config or {}).get("configurable", {}).get("jobs_provider")
    for tc in tool_calls[:4]:
        args = dict(tc.get("args", {}))
        if jobs_provider:
            args["provider_override"] = jobs_provider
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

    # Broaden titles: strip seniority prefixes OR rotate next variant to index 0 so fetch_postings queries a new title
    simplified_role = role
    for prefix in ("Senior ", "Lead ", "Principal ", "Staff ", "Junior ", "Entry "):
        if simplified_role.lower().startswith(prefix.lower()):
            simplified_role = simplified_role[len(prefix):]
    variants = list(plan.get("title_variants") or [])
    if simplified_role and (not variants or simplified_role != variants[0]):
        if simplified_role in variants:
            variants.remove(simplified_role)
        variants.insert(0, simplified_role)
    elif len(variants) > 1:
        # Rotate second variant to front so retry doesn't re-query the identical string
        variants.append(variants.pop(0))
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

    expected_skills = (state.get("search_plan") or {}).get("expected_skills") or []
    sends: list[Send] = []
    for i in range(0, len(postings), BATCH_SIZE):
        chunk = postings[i : i + BATCH_SIZE]
        sends.append(
            Send(
                "extract_batch",
                {
                    "batch": chunk,
                    "batch_idx": i // BATCH_SIZE,
                    "expected_skills": expected_skills,
                },
            )
        )
    return sends


def extract_batch(batch_state: dict[str, Any], config: RunnableConfig) -> dict[str, Any]:
    """Parallel worker node: deterministic extraction of skills, seniority, work mode, and text salaries."""
    chunk: list[dict[str, Any]] = batch_state.get("batch") or []
    batch_idx: int = batch_state.get("batch_idx", 0)
    extra_skills: list[str] = batch_state.get("expected_skills") or []
    if not chunk:
        return {"extracted_records": []}

    records = [extract_posting_deterministic(p, extra_skills=extra_skills) for p in chunk]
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
    analytics = state.get("analytics_summary") or {}
    role = state.get("role", "Unknown Role")
    location = state.get("location", "Unknown Location")

    # Handle 0-posting runs gracefully without fabricating insights via LLM
    if int(analytics.get("total_postings", 0)) == 0:
        empty_brief = MarketBrief(
            summary=f"No live job postings were found for {role} in {location}.",
            insights=[
                EvidenceInsight(
                    finding=f"0 matching postings returned after {state.get('retry_count', 0)} broadening retries.",
                    confidence="Low",
                    posting_count=0,
                    evidence_ids=[],
                )
            ],
            recommendations=Recommendations(
                suggested_title=role,
                salary_band="Not disclosed (0 postings)",
                top_skills=(state.get("search_plan") or {}).get("expected_skills", [])[:5],
            ),
            campaign_strategy=CampaignStrategy(
                pay_transparency_note="Insufficient market data; consider disclosing a competitive band to attract initial applicants.",
                title_optimization=f"Test broader adjacent titles alongside '{role}'.",
                ad_posture="Start with broader geo/title targeting and monitor impression volume.",
            ),
            hiring_outlook=HiringOutlook(
                rating="Hard to fill",
                reason="No matching open postings found in the selected job source/window.",
            ),
            run_notes=RunNotes(
                questions_asked=state.get("clarifying_questions") or [],
                answers_given=state.get("clarification_answers") or {},
                postings_analysed=0,
                retries_used=int(state.get("retry_count", 0)),
                assumptions=[
                    "0 postings returned by the Jobs API; check API errors, title specificity, or widen location/date window."
                ],
            ),
        )
        md = _render_markdown(empty_brief, role=role, location=location)
        return {
            "brief_json": empty_brief.model_dump(),
            "brief_markdown": md,
            "execution_trace": ["Generated empty-market brief (0 postings found)"],
        }

    llm = _resolve_llm(config)
    # Omit bulky lookup table and alias long posting IDs (e.g. 420-char JSearch IDs) to short E1..En refs
    ref_to_id: dict[str, str] = {}
    id_to_ref: dict[str, str] = {}

    def _shorten_ids(ids: list[str], limit: int = 2) -> list[str]:
        out: list[str] = []
        for raw_id in (ids or [])[:limit]:
            sid = str(raw_id)
            if sid not in id_to_ref:
                ref = f"E{len(ref_to_id) + 1}"
                id_to_ref[sid] = ref
                ref_to_id[ref] = sid
            out.append(id_to_ref[sid])
        return out

    analytics_for_llm = {k: v for k, v in analytics.items() if k != "posting_lookup"}
    if "top_skills" in analytics_for_llm:
        analytics_for_llm["top_skills"] = [
            {**s, "evidence_ids": _shorten_ids(s.get("evidence_ids") or [])}
            for s in analytics_for_llm["top_skills"][:6]
        ]
    for key in ("top_employers", "top_titles"):
        if key in analytics_for_llm:
            analytics_for_llm[key] = [
                {**item, "evidence_ids": _shorten_ids(item.get("evidence_ids") or [])}
                for item in analytics_for_llm[key][:5]
            ]
    for key in ("seniority_evidence_ids", "work_mode_evidence_ids"):
        if isinstance(analytics_for_llm.get(key), dict):
            analytics_for_llm[key] = {
                k: _shorten_ids(v) for k, v in analytics_for_llm[key].items()
            }
    if isinstance(analytics_for_llm.get("compensation"), dict):
        comp = dict(analytics_for_llm["compensation"])
        comp["evidence_ids"] = _shorten_ids(comp.get("evidence_ids") or [])
        analytics_for_llm["compensation"] = comp

    currency = (state.get("currency") or "USD").upper()
    inr_rule = (
        "\n6. IMPORTANT: Currency is INR. Express ALL salary figures in Lakhs ONLY "
        "(e.g., '₹14.75 Lakhs' or '₹11.90 – 15.80 Lakhs / year'), using the pre-formatted INR fields "
        "in `compensation`. NEVER duplicate amounts in both Lakhs and raw numbers, and NEVER use millions (M)."
        if currency == "INR"
        else ""
    )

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
                f"{inr_rule}"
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
                f"Deterministic analytics:\n{json.dumps(analytics_for_llm, separators=(',', ':'))}"
            )
        ),
    ]

    brief = invoke_structured_with_retry(llm, MarketBrief, prompt)
    # Restore real posting IDs from short E1..En aliases
    for ins in brief.insights:
        ins.evidence_ids = [ref_to_id.get(eid, eid) for eid in ins.evidence_ids]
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
