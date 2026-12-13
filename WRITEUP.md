# Talent Market Scout Agent — Technical Write-Up

## 1. Architecture
The agent is built as an explicit **LangGraph `StateGraph`** backed by a typed `ScoutState` (`TypedDict`) with `operator.add` reducers for parallel fan-in and real-time observability traces.

- **Hybrid LLM + Deterministic Split:** LLMs are used strictly for semantic tasks—ambiguity & seniority detection (`ClarificationCheck`), query & role-tailored skill planning (`SearchPlan`), and executive synthesis (`MarketBrief`). All per-posting attribute extraction (`extract_posting_deterministic` using canonical synonym regexes + role-tailored `expected_skills`) and numerical aggregations (medians, 25th–75th IQR, pay-disclosure rates, per-posting skill counts, INR Lakhs formatting, and Draft JD gap diffs) are computed **deterministically in Python** (`analytics.py`). This eliminates LLM arithmetic hallucinations, avoids per-posting LLM token bottlenecks, and ensures every insight links back to exact `posting_id`s.
- **Scaling via `Send` API:** When postings are gathered, `fan_out_batches` dispatches 8-posting chunks in parallel via LangGraph `Send("extract_batch", ...)` (tested up to 220+ postings) and merges them cleanly into `extracted_records`.
- **Multi-Source Jobs Tool (`tools.py`):** A single `@tool search_jobs` unifies `Adzuna`, `JSearch` (RapidAPI & OpenWebNinja), and `Remotive`, supporting `auto` selection or concurrent `all` aggregation with cross-source deduplication.
- **Persistent Checkpointing & Run History:** The FastAPI backend (`api.py`) compiles the graph with `SqliteSaver` (`.scout_cache/checkpoints.db`) and stores completed briefs in SQLite (`.scout_cache/runs.db`) while streaming node-level updates over Server-Sent Events (SSE) to the React Spotlight UI. `InMemoryStore` persists user currency preferences across separate `thread_id`s.

## 2. Human-in-the-Loop (HITL)
- **Pause #1 (`clarify_user`):** `route_after_intake` inspects `request_clear` (enforcing role, city/region, and seniority level). Ambiguous inputs (e.g., `"Engineer, Texas"` or `"Data Analyst, Bangalore"` without seniority) route to `clarify_user`, which calls `interrupt({"type": "clarification", "questions": [...]})`. Both the CLI and React/Streamlit UIs catch `__interrupt__`, collect 1–3 answers, and resume the exact same node via `Command(resume=answers)`.
- **Pause #2 (`review_plan`, optional):** Allows a Customer Success Manager to inspect/edit generated title variants, location, and seniority before spending Jobs API quota.

## 3. Failure Modes (Honest Assessment)
1. **Low Salary Disclosure in Certain Geographies:** In markets where $<20\%$ of postings list pay, the median/IQR reflects a small, potentially biased subset (flagged explicitly via `Low`/`Medium` confidence tags and `disclosure_rate_pct`).
2. **Synonym & Location Granularity:** Niche titles may return $<15$ postings even after 2 broadening retries (`broaden_search` strips seniority prefixes, rotates title variants, widens `date_days`, and falls back from city to state/region). If 0 postings are returned, `write_brief` generates a deterministic empty-market brief without calling the LLM.
3. **Malformed Structured Output:** Smaller or local LLMs occasionally fail strict Pydantic tool/JSON schemas; `invoke_structured_with_retry` mitigates this with automatic retries and `json_mode` fallback, though frontier cloud models remain more reliable.

## 4. What's Next
- **Persistent Preference Store:** Swap `InMemoryStore` for `PostgresStore` alongside `SqliteSaver` / `PostgresSaver` for multi-user cloud deployments.
- **Additional ATS Connectors:** Add direct `@tool` connectors (e.g., Greenhouse, Lever, USAJOBS) alongside Adzuna/JSearch/Remotive.
- **Live FX Normalization & Historical Trend Tracking:** Normalize multi-currency postings and compare weekly snapshots per role/geo to surface demand velocity over time.
