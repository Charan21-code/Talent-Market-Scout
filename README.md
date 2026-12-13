# Talent Market Scout Agent

A human-in-the-loop **Talent Market Scout Agent** built with **LangGraph** and **LangChain**. It turns a hiring request into an evidence-backed talent market brief—covering open job volume, compensation bands, top skills, hiring outlook, and Joveo-style programmatic campaign strategy.

---

## Architecture Overview

```mermaid
flowchart TD
    START([User Request + Optional Draft JD]) --> A[intake_and_load_prefs<br/>Load LangGraph Store prefs]
    A --> B{request_clear?}
    B -- "No (ambiguous)" --> C["clarify_user<br/>interrupt(): 1-3 questions"]
    C -- "Command(resume=answers)" --> D[plan_search<br/>Draft title variants, geo, dates]
    B -- "Yes (clear)" --> D
    D --> E["review_plan (Optional 2nd Pause)<br/>interrupt(): approve/edit search plan"]
    E -- "Command(resume=edited_plan)" --> F["fetch_postings<br/>@tool Adzuna API + dedupe"]
    F --> G{enough_postings?}
    G -- "Too few & retries < 2" --> H[broaden_search<br/>Relax titles/geo/dates]
    H --> F
    G -- "Yes OR retries == 2" --> I["fan_out_batches (Send API)<br/>Parallel map over <=40-posting chunks"]
    I --> J["extract_batch (Worker Node)<br/>LLM extracts skills, pay, seniority"]
    J --> K[aggregate_and_compute<br/>Deterministic Python stats + JD diff]
    K --> L[write_brief<br/>Structured Pydantic MarketBrief + MD]
    L --> M([END: Brief + Evidence + Trace])
```

### Key Features
- **Explicit LangGraph `StateGraph` (`src/talent_scout/graph.py`):** Typed `ScoutState` with `MemorySaver` checkpointer for thread-safe pause/resume and `InMemoryStore` for cross-run user preferences (e.g., preferred currency).
- **Human-in-the-Loop (`interrupt` + `Command(resume=...)`):**
  1. **Clarification Pause:** Automatically pauses when a request is ambiguous (e.g., `"Engineer, Texas"`) and resumes with 1–3 targeted answers.
  2. **Optional Plan Review Pause:** Lets a Customer Success Manager inspect or edit title variants and location before querying the Jobs API.
- **Parallel Batch Analysis (`Send` API):** Splits large posting sets ($>200$ postings) into 40-posting chunks and extracts skills, seniority, and work mode in parallel.
- **Hybrid Zero-Hallucination Grounding (`src/talent_scout/analytics.py`):** LLMs normalize messy text; Python deterministically computes medians, middle-50% IQR, disclosure rates, per-posting skill counts (merging variants like `Postgres` $\rightarrow$ `PostgreSQL`), and attaches traceable `evidence_ids`.
- **Joveo Campaign & JD Readiness:** Translates market data into pay-transparency edge, title optimization, ad bidding posture, and an optional **Draft JD Gap Check**.
- **Model-Agnostic LLM Factory (`src/talent_scout/llm.py`):** Supports Cloud APIs (`gemini`, `openai`, `anthropic`) and Local endpoints (`ollama`, `openai_compatible`).

---

## Setup & Installation

1. **Clone and create a virtual environment:**
   ```bash
   python -m venv .venv
   # Windows:
   .venv\Scripts\activate
   # macOS/Linux:
   source .venv/bin/activate
   pip install -r requirements.txt
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Fill in your chosen LLM provider key (`GEMINI_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY`) and your free **Adzuna API** credentials (`ADZUNA_APP_ID`, `ADZUNA_APP_KEY` from https://developer.adzuna.com/).

---

## How to Run

### 1. Streamlit Web UI (Recommended)
```bash
streamlit run app.py
```
Supports interactive HITL pause cards, live execution timeline, expandable evidence citations, optional Draft JD gap check, and JSON/Markdown downloads.

### 2. Interactive CLI
```bash
# Clear request
python -m talent_scout.cli "Data Analyst, Bangalore" --out samples/clear_run

# Ambiguous request (triggers HITL pause)
python -m talent_scout.cli "Engineer, Texas" --out samples/ambiguous_run

# Enable optional 2nd pause (Search Plan Review) + Draft JD comparison
python -m talent_scout.cli "Senior Backend Engineer, Austin TX" --review-plan --jd-file my_jd.txt
```

### 3. Run Automated Tests
```bash
pytest -v
```

---

## Known Limitations
- **Adzuna Coverage & Salary Disclosure:** Adzuna's free tier returns up to 50 postings per page and some markets (e.g., India) have lower explicit salary disclosure rates; predicted Adzuna salaries are excluded from median calculations to avoid synthetic skew.
- **Currency Conversion:** Salary stats are reported in the target market's native currency without live FX conversion when mixing multi-country postings.
- **In-Memory Persistence:** `MemorySaver` and `InMemoryStore` reset when the process restarts (swap to `SqliteSaver` / `PostgresStore` for multi-user production).
