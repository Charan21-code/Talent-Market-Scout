# Talent Market Scout Agent — Technical Write-Up

## 1. Architecture
The agent is built as an explicit **LangGraph `StateGraph`** backed by a typed `ScoutState` (`TypedDict`) with `operator.add` reducers for parallel fan-in and observability traces.

- **Hybrid LLM + Deterministic Split:** LLMs are used strictly for semantic tasks—ambiguity detection (`ClarificationCheck`), query planning (`SearchPlan`), tool invocation (`@tool search_jobs`), parallel attribute extraction (`BatchExtraction`), and executive synthesis (`MarketBrief`). All numerical aggregations (medians, 25th–75th IQR, pay-disclosure rates, per-posting skill counts, and optional Draft JD gap diffs) are computed **deterministically in Python** (`analytics.py`). This eliminates LLM arithmetic hallucinations and ensures every insight links back to exact `posting_id`s.
- **Scaling via `Send` API:** When postings exceed a single context window (e.g., $>200$ postings), `fan_out_batches` dispatches 40-posting chunks in parallel via LangGraph `Send("extract_batch", ...)` and merges them cleanly into `extracted_records`.
- **Cross-Run Memory (`Store`):** An `InMemoryStore` persists user preferences (such as preferred currency) across separate `thread_id`s.

## 2. Human-in-the-Loop (HITL)
- **Checkpointer:** Compiled with `MemorySaver()` so paused executions serialize state per `thread_id`.
- **Pause #1 (`clarify_user`):** `route_after_intake` inspects `request_clear`. Ambiguous inputs (e.g., `"Engineer, Texas"`) route to `clarify_user`, which calls `interrupt({"type": "clarification", "questions": [...]})`. Both the CLI and Streamlit UI catch `__interrupt__`, collect 1–3 answers, and resume the exact same node via `Command(resume=answers)`.
- **Pause #2 (`review_plan`, optional):** Allows a Customer Success Manager to inspect/edit generated title variants and lookback windows before spending Jobs API quota.

## 3. Failure Modes (Honest Assessment)
1. **Low Salary Disclosure in Certain Geographies:** In markets where $<20\%$ of postings list pay, the median/IQR reflects a small, potentially biased subset (flagged explicitly via `Low`/`Medium` confidence tags and `disclosure_rate_pct`).
2. **Adzuna Synonym & Location Granularity:** Some niche titles return $<15$ postings even after 2 broadening retries (`broaden_search` strips seniority prefixes, widens `date_days`, and falls back from city to state/region). The agent never crashes—it continues with available postings and documents the thin sample in `run_notes`.
3. **Malformed Structured Output:** Smaller or local LLMs occasionally fail strict Pydantic tool/JSON schemas; `invoke_structured_with_retry` mitigates this with automatic retries, though frontier cloud models remain noticeably more reliable.

## 4. What's Next
- **Persistent Storage:** Swap `MemorySaver` / `InMemoryStore` for `SqliteSaver` or `PostgresStore` for multi-user persistence across server restarts.
- **Multi-Source Aggregation:** Add additional `@tool` connectors (e.g., USAJOBS, Greenhouse/Lever public boards) alongside Adzuna to improve coverage and salary completeness.
- **Live FX Normalization & Historical Trend Tracking:** Normalize multi-currency postings and store weekly snapshots per role/geo to show demand velocity over time.
