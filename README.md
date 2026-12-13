# Talent Market Scout Agent

A human-in-the-loop **Talent Market Scout Agent** built with **LangGraph**, **LangChain**, **FastAPI (SSE)**, and **React + TypeScript**. It turns a hiring request into an evidence-backed talent market brief—covering open job volume, compensation bands, top skills, hiring outlook, and Joveo-style programmatic campaign strategy.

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
    E -- "Command(resume=edited_plan)" --> F["fetch_postings<br/>@tool search_jobs (Adzuna/JSearch/Remotive) + dedupe"]
    F --> G{enough_postings?}
    G -- "Too few & retries < 2" --> H[broaden_search<br/>Relax titles/geo/dates]
    H --> F
    G -- "Yes OR retries == 2" --> I["fan_out_batches (Send API)<br/>Parallel map over posting chunks"]
    I --> J["extract_batch (Worker Node)<br/>Deterministic regex + role-tailored skills"]
    J --> K[aggregate_and_compute<br/>Deterministic Python stats + JD diff]
    K --> L[write_brief<br/>Structured Pydantic MarketBrief + MD]
    L --> M([END: Brief + Evidence + Trace])
```

### Key Features
- **Explicit LangGraph `StateGraph` (`src/talent_scout/graph.py`):** Typed `ScoutState` with `SqliteSaver` persistent checkpointer (`.scout_cache/checkpoints.db`) for thread-safe pause/resume across restarts, `MemorySaver` fallback for CLI/tests, and `InMemoryStore` for cross-run user preferences (e.g., preferred currency).
- **Human-in-the-Loop (`interrupt` + `Command(resume=...)`):**
  1. **Clarification Pause:** Automatically pauses when role, city/region, or seniority level is missing/ambiguous (e.g., `"Engineer, Texas"` or `"Data Analyst, Bangalore"`) and resumes with 1–3 targeted answers.
  2. **Optional Plan Review Pause:** Lets a Customer Success Manager inspect or edit title variants, location, and seniority before querying the Jobs API.
- **Multi-Source Jobs Retrieval (`src/talent_scout/tools.py`):** Supports `adzuna`, `jsearch` (RapidAPI & OpenWebNinja), `remotive`, `auto`, and `all` (concurrent fetch across Adzuna + JSearch with deduplication).
- **Parallel Batch Extraction (`Send` API):** Splits large posting sets ($>200$ postings) into chunks and extracts role-tailored skills, seniority, work mode, and text salaries in parallel with zero extra LLM token cost per posting.
- **Hybrid Zero-Hallucination Grounding (`src/talent_scout/analytics.py`):** LLMs handle semantic planning and executive synthesis; Python deterministically computes medians, middle-50% IQR, disclosure rates, per-posting skill counts (merging variants like `Postgres` $\rightarrow$ `PostgreSQL`), Indian Lakhs formatting for `INR`, and traceable `evidence_ids`.
- **Full-Stack Web App (`src/talent_scout/api.py` + `frontend/`):** FastAPI SSE streaming backend with SQLite recent-run history (`.scout_cache/runs.db`) and a React + Tailwind + Recharts Spotlight UI.
- **Model-Agnostic LLM Factory (`src/talent_scout/llm.py`):** Supports Cloud APIs (`gemini`, `openai`, `anthropic`, `groq`) and Local endpoints (`ollama`, `openai_compatible`).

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
   pip install -e .
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Fill in your chosen LLM provider key (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `GROQ_API_KEY`) and Jobs API credentials (`ADZUNA_APP_ID` + `ADZUNA_APP_KEY`, `JSEARCH_API_KEY`, or use `JOBS_API_PROVIDER=remotive` with zero keys).

3. **Install frontend dependencies (for the React + FastAPI Web UI):**
   ```bash
   cd frontend
   npm install
   npm run build
   cd ..
   ```

---

## How to Run

### 1. FastAPI + React Web UI (Recommended)
Start the FastAPI backend (which also serves the built `frontend/dist` bundle):
```bash
uvicorn talent_scout.api:app --reload --port 8000
```
For frontend hot-reload during development, run Vite in a second terminal:
```bash
cd frontend
npm run dev
```
Supports live LangGraph Spotlight execution over SSE, interactive HITL pause cards, Recent Runs history, Evidence Explorer filtering, Draft JD Skill Gap checks, and Markdown/JSON copy & export.

### 2. Streamlit Web UI (Alternative)
```bash
streamlit run app.py
```

### 3. Interactive CLI
```bash
# Clear request
python -m talent_scout.cli "Senior Data Analyst, Bangalore" --out samples/clear_run

# Ambiguous request (triggers HITL pause)
python -m talent_scout.cli "Engineer, Texas" --out samples/ambiguous_run

# Enable optional 2nd pause (Search Plan Review) + Draft JD comparison
python -m talent_scout.cli "Senior Backend Engineer, Austin TX" --review-plan --jd-file my_jd.txt
```

### 4. Run Automated Tests
```bash
pytest -v
```

---

## Known Limitations
- **Jobs API Coverage & Salary Disclosure:** Adzuna's free tier returns up to 50 postings per page and some markets (e.g., India) have lower explicit salary disclosure rates; predicted Adzuna salaries are excluded from median calculations to avoid synthetic skew.
- **Currency Normalization:** Salary stats are filtered to match the target market's currency without live FX conversion when mixing multi-country postings.
- **In-Memory User Preferences:** While graph checkpoints and run history persist in SQLite (`.scout_cache/`), `InMemoryStore` user preferences reset on process restart (swap to `PostgresStore` for multi-user cloud deployments).
