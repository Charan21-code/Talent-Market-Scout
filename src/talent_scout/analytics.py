"""Deterministic market analytics, salary normalization, skill canonicalization, and JD gap diff."""

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
import re
import statistics
from typing import Any, Optional

SKILL_SYNONYMS: dict[str, str] = {
    "postgres": "PostgreSQL",
    "postgresql": "PostgreSQL",
    "py": "Python",
    "python": "Python",
    "js": "JavaScript",
    "javascript": "JavaScript",
    "ts": "TypeScript",
    "typescript": "TypeScript",
    "k8s": "Kubernetes",
    "kubernetes": "Kubernetes",
    "aws": "AWS",
    "amazon web services": "AWS",
    "gcp": "GCP",
    "google cloud": "GCP",
    "google cloud platform": "GCP",
    "azure": "Azure",
    "microsoft azure": "Azure",
    "powerbi": "Power BI",
    "power bi": "Power BI",
    "reactjs": "React",
    "react.js": "React",
    "react": "React",
    "nodejs": "Node.js",
    "node.js": "Node.js",
    "sql": "SQL",
    "nosql": "NoSQL",
    "dbt": "dbt",
    "snowflake": "Snowflake",
    "tableau": "Tableau",
    "excel": "Excel",
    "spark": "Apache Spark",
    "apache spark": "Apache Spark",
    "pyspark": "Apache Spark",
    "langgraph": "LangGraph",
    "langchain": "LangChain",
    "docker": "Docker",
    "terraform": "Terraform",
    "git": "Git",
    "ci/cd": "CI/CD",
    "cicd": "CI/CD",
    "machine learning": "Machine Learning",
    "ml": "Machine Learning",
    "llm": "LLMs",
    "llms": "LLMs",
    "fastapi": "FastAPI",
    "django": "Django",
    "flask": "Flask",
    "java": "Java",
    "c++": "C++",
    "golang": "Go",
    "go": "Go",
    "r": "R",
    "looker": "Looker",
    "airflow": "Apache Airflow",
    "apache airflow": "Apache Airflow",
    "kafka": "Apache Kafka",
    "apache kafka": "Apache Kafka",
}


def canonicalize_skill(skill: str) -> str:
    """Map spelling variants to a canonical skill name."""
    cleaned = re.sub(r"\s+", " ", (skill or "").strip())
    if not cleaned:
        return ""
    lower = cleaned.lower()
    if lower in SKILL_SYNONYMS:
        return SKILL_SYNONYMS[lower]
    # Preserve acronyms or title-case multi-word terms
    return cleaned if any(c.isupper() for c in cleaned) else cleaned.title()


def normalize_annual_salary(
    amount: Optional[float],
    period: Optional[str] = None,
) -> Optional[float]:
    """Normalize a salary figure to an annual amount.

    Uses explicit period when known, and a safe heuristic for hourly rates (< 250).
    """
    if amount is None or amount <= 0:
        return None
    p = (period or "").strip().lower()
    if p in {"hour", "hourly", "hr"}:
        return round(amount * 2080, 2)
    if p in {"day", "daily"}:
        return round(amount * 260, 2)
    if p in {"week", "weekly"}:
        return round(amount * 52, 2)
    if p in {"month", "monthly"}:
        return round(amount * 12, 2)
    if p in {"year", "annual", "yearly", "pa"}:
        return round(amount, 2)
    # Heuristic fallback when period is omitted
    if amount < 250:
        return round(amount * 2080, 2)
    return round(amount, 2)


def confidence_for_count(posting_count: int) -> str:
    """Assign confidence tag based on transparent, justifiable thresholds."""
    if posting_count >= 25:
        return "High"
    if posting_count >= 10:
        return "Medium"
    return "Low"


def format_indian_number(amount: float) -> str:
    """Format an integer/float using the Indian numbering system (e.g., 14,75,000)."""
    n = int(round(amount))
    sign = "-" if n < 0 else ""
    s = str(abs(n))
    if len(s) <= 3:
        return f"{sign}{s}"
    last3 = s[-3:]
    rest = s[:-3]
    groups = []
    while len(rest) > 2:
        groups.append(rest[-2:])
        rest = rest[:-2]
    if rest:
        groups.append(rest)
    return f"{sign}{','.join(reversed(groups))},{last3}"


def format_currency_value(amount: Optional[float], currency: str = "USD") -> str:
    """Format a salary figure; uses Lakhs + Indian numbering system when currency is INR."""
    if amount is None:
        return "Not disclosed"
    ccy = (currency or "USD").strip().upper()
    if ccy == "INR":
        lakhs = amount / 100_000.0
        return f"₹{lakhs:.2f} Lakhs (₹{format_indian_number(amount)})"
    return f"{ccy} {int(round(amount)):,}"


def _percentile(sorted_vals: list[float], pct: float) -> float:
    """Compute linear-interpolated percentile on a non-empty sorted list."""
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    k = (len(sorted_vals) - 1) * pct
    f = int(k)
    c = min(f + 1, len(sorted_vals) - 1)
    return sorted_vals[f] + (k - f) * (sorted_vals[c] - sorted_vals[f])


def _parse_created_dt(created: str) -> Optional[datetime]:
    if not created:
        return None
    try:
        iso = created.replace("Z", "+00:00")
        dt = datetime.fromisoformat(iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def compute_analytics(
    postings: list[dict[str, Any]],
    extracted_records: list[dict[str, Any]],
    target_currency: str = "USD",
    draft_jd: Optional[str] = None,
) -> dict[str, Any]:
    """Compute exact, traceable market metrics from postings and LLM extractions."""
    total = len(postings)
    by_id: dict[str, dict[str, Any]] = {str(p.get("id", "")): p for p in postings if p.get("id")}
    ext_by_id: dict[str, dict[str, Any]] = {
        str(r.get("posting_id", "")): r for r in extracted_records if r.get("posting_id")
    }

    now = datetime.now(timezone.utc)
    recent_7d = 0
    recent_30d = 0
    employer_counter: Counter[str] = Counter()
    title_counter: Counter[str] = Counter()

    mid_salaries: list[float] = []
    salary_evidence_ids: list[str] = []
    skill_posting_ids: dict[str, list[str]] = defaultdict(list)
    seniority_counter: Counter[str] = Counter()
    work_mode_counter: Counter[str] = Counter()

    for idx, p in enumerate(postings):
        pid = str(p.get("id") or f"idx-{idx}")
        company = (p.get("company") or "Unknown Employer").strip()
        if company and company.lower() != "unknown employer":
            employer_counter[company] += 1
        title = (p.get("title") or "").strip()
        if title:
            title_counter[title] += 1

        dt = _parse_created_dt(p.get("created") or "")
        if dt is not None:
            age = now - dt
            if age <= timedelta(days=7):
                recent_7d += 1
            if age <= timedelta(days=30):
                recent_30d += 1

        ext = ext_by_id.get(pid, {})

        # Salary: prefer API metadata unless missing, then fallback to LLM text extraction
        s_min = normalize_annual_salary(p.get("salary_min"), p.get("salary_period"))
        s_max = normalize_annual_salary(p.get("salary_max"), p.get("salary_period"))
        if s_min is None and s_max is None:
            s_min = normalize_annual_salary(ext.get("salary_min_annual"), "annual")
            s_max = normalize_annual_salary(ext.get("salary_max_annual"), "annual")

        # Exclude predicted-only Adzuna estimates if marked predicted and no explicit text salary
        is_predicted = bool(p.get("salary_is_predicted")) and ext.get("salary_min_annual") is None
        if not is_predicted and (s_min is not None or s_max is not None):
            if s_min is not None and s_max is not None:
                mid = (s_min + s_max) / 2.0
            else:
                mid = s_min if s_min is not None else float(s_max)
            mid_salaries.append(mid)
            salary_evidence_ids.append(pid)

        # Skills: deduplicate per posting after canonicalization
        raw_skills = ext.get("skills") or []
        seen_for_posting: set[str] = set()
        for sk in raw_skills:
            canon = canonicalize_skill(str(sk))
            if canon and canon not in seen_for_posting:
                seen_for_posting.add(canon)
                skill_posting_ids[canon].append(pid)

        if ext.get("seniority") and ext["seniority"] != "Unknown":
            seniority_counter[ext["seniority"]] += 1
        if ext.get("work_mode") and ext["work_mode"] != "Unknown":
            work_mode_counter[ext["work_mode"]] += 1

    # Salary statistics
    mid_salaries.sort()
    disclosed_count = len(mid_salaries)
    disclosure_pct = round((disclosed_count / total) * 100, 1) if total > 0 else 0.0
    med_val = round(statistics.median(mid_salaries), 0) if disclosed_count else None
    p25_val = round(_percentile(mid_salaries, 0.25), 0) if disclosed_count else None
    p75_val = round(_percentile(mid_salaries, 0.75), 0) if disclosed_count else None
    min_val = round(mid_salaries[0], 0) if disclosed_count else None
    max_val = round(mid_salaries[-1], 0) if disclosed_count else None

    salary_stats: dict[str, Any] = {
        "disclosed_count": disclosed_count,
        "disclosure_rate_pct": disclosure_pct,
        "currency": target_currency,
        "period": "annual",
        "median": med_val,
        "p25": p25_val,
        "p75": p75_val,
        "min": min_val,
        "max": max_val,
        "median_formatted": format_currency_value(med_val, target_currency) if med_val else None,
        "p25_formatted": format_currency_value(p25_val, target_currency) if p25_val else None,
        "p75_formatted": format_currency_value(p75_val, target_currency) if p75_val else None,
        "evidence_ids": salary_evidence_ids[:10],
    }

    # Ranked skills
    ranked_skills = sorted(
        skill_posting_ids.items(),
        key=lambda item: len(item[1]),
        reverse=True,
    )
    top_skills = [
        {
            "skill": skill,
            "count": len(pids),
            "pct": round((len(pids) / total) * 100, 1) if total > 0 else 0.0,
            "confidence": confidence_for_count(len(pids)),
            "evidence_ids": pids[:8],
        }
        for skill, pids in ranked_skills[:15]
    ]

    # Optional JD Gap Analysis
    jd_gap: Optional[dict[str, Any]] = None
    if draft_jd and draft_jd.strip():
        jd_lower = draft_jd.lower()
        top_8 = [s["skill"] for s in top_skills[:8]]
        matched: list[str] = []
        missing: list[str] = []
        for sk in top_8:
            variants = [k for k, v in SKILL_SYNONYMS.items() if v == sk] + [sk.lower()]
            if any(re.search(rf"\b{re.escape(v)}\b", jd_lower) for v in variants):
                matched.append(sk)
            else:
                missing.append(sk)
        jd_gap = {
            "matched_skills": matched,
            "missing_top_skills": missing,
        }

    return {
        "total_postings": total,
        "recent_7d_count": recent_7d,
        "recent_30d_count": recent_30d,
        "top_employers": [
            {"company": c, "count": n} for c, n in employer_counter.most_common(5)
        ],
        "top_titles": [
            {"title": t, "count": n} for t, n in title_counter.most_common(5)
        ],
        "compensation": salary_stats,
        "top_skills": top_skills,
        "seniority_breakdown": dict(seniority_counter),
        "work_mode_breakdown": dict(work_mode_counter),
        "jd_gap": jd_gap,
        "posting_lookup": {
            pid: {
                "title": p.get("title"),
                "company": p.get("company"),
                "location": p.get("location"),
                "url": p.get("url"),
            }
            for pid, p in by_id.items()
        },
    }
