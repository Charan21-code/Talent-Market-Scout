"""Typed LangGraph state schema for the Talent Market Scout Agent."""

import operator
from typing import Annotated, Any, Optional, TypedDict


class ScoutState(TypedDict, total=False):
    """Explicit graph state passed between all LangGraph nodes.

    Fields are grouped by lifecycle stage:
    - Input & configuration: raw_request, draft_jd, user_id, skip_plan_review
    - Normalized request: role, location, seniority, remote_preference, currency, target_count
    - HITL clarification: request_clear, clarifying_questions, clarification_answers
    - Search & retrieval: search_plan, retry_count, postings
    - Parallel batch analysis: extracted_records (aggregated via operator.add)
    - Deterministic analytics & brief: analytics_summary, brief_json, brief_markdown
    - Observability: execution_trace, errors (both aggregated via operator.add)
    """

    # Input & configuration
    user_id: str
    raw_request: str
    draft_jd: Optional[str]
    skip_plan_review: bool

    # Normalized hiring parameters
    role: str
    location: str
    seniority: Optional[str]
    remote_preference: Optional[str]
    currency: str
    target_count: int
    date_days: int

    # Step 2: Human-in-the-loop clarification
    request_clear: bool
    clarifying_questions: list[str]
    clarification_answers: dict[str, str]

    # Step 3: Search planning & posting retrieval
    search_plan: Optional[dict[str, Any]]
    retry_count: int
    postings: list[dict[str, Any]]

    # Step 4: Parallel batch extraction (Send API fan-in reducer)
    extracted_records: Annotated[list[dict[str, Any]], operator.add]

    # Step 4/5: Deterministic stats & final structured brief
    analytics_summary: Optional[dict[str, Any]]
    brief_json: Optional[dict[str, Any]]
    brief_markdown: Optional[str]

    # Observability & graceful error tracking
    execution_trace: Annotated[list[str], operator.add]
    errors: Annotated[list[str], operator.add]
