"""Provider-independent Jobs API LangChain tool (JSearch, Adzuna, Remotive) and normalization helpers."""

from concurrent.futures import ThreadPoolExecutor
import os
import re
import time
from typing import Any, Optional

import httpx
from langchain_core.tools import tool

COUNTRY_NAMES_FOR_LOCATION = {
    "india", "us", "usa", "united states", "uk", "united kingdom", "gb",
    "canada", "australia", "germany", "france", "netherlands", "singapore",
}

COUNTRY_DEFAULT_CURRENCY: dict[str, str] = {
    "us": "USD",
    "in": "INR",
    "gb": "GBP",
    "ca": "CAD",
    "au": "AUD",
    "de": "EUR",
    "fr": "EUR",
    "nl": "EUR",
    "sg": "SGD",
}

VALID_ADZUNA_COUNTRIES = set(COUNTRY_DEFAULT_CURRENCY.keys()) | {
    "at", "be", "br", "ch", "es", "it", "mx", "nz", "pl", "za"
}


def normalize_country_code(country: str) -> str:
    """Ensure country code is a valid 2-letter ISO country code."""
    code = (country or "us").strip().lower()
    if code in {"uk"}:
        return "gb"
    if code in {"usa", "united states"}:
        return "us"
    if code in {"india"}:
        return "in"
    return code if code in VALID_ADZUNA_COUNTRIES else "us"


def normalize_posting(raw: dict[str, Any], country_code: str = "us") -> dict[str, Any]:
    """Normalize a raw Adzuna job posting into a consistent dictionary."""
    company_obj = raw.get("company") or {}
    location_obj = raw.get("location") or {}
    company_name = (
        company_obj.get("display_name")
        if isinstance(company_obj, dict)
        else str(company_obj)
    ) or "Unknown Employer"
    location_name = (
        location_obj.get("display_name")
        if isinstance(location_obj, dict)
        else str(location_obj)
    ) or ""

    salary_min = raw.get("salary_min")
    salary_max = raw.get("salary_max")
    salary_is_predicted = str(raw.get("salary_is_predicted", "0")) == "1"

    return {
        "id": str(raw.get("id", "")),
        "title": (raw.get("title") or "").strip(),
        "company": company_name.strip(),
        "location": location_name.strip(),
        "salary_min": float(salary_min) if salary_min is not None else None,
        "salary_max": float(salary_max) if salary_max is not None else None,
        "salary_is_predicted": salary_is_predicted,
        "salary_currency": COUNTRY_DEFAULT_CURRENCY.get(country_code, "USD"),
        "salary_period": "annual",
        "created": raw.get("created") or "",
        "description": re.sub(r"\s+", " ", (raw.get("description") or "")).strip(),
        "url": raw.get("redirect_url") or "",
    }


def normalize_jsearch_posting(raw: dict[str, Any], country_code: str = "us") -> dict[str, Any]:
    """Normalize a raw JSearch (RapidAPI) job posting into the standard schema."""
    city = raw.get("job_city") or ""
    state = raw.get("job_state") or ""
    country = raw.get("job_country") or ""
    loc_parts = [p for p in (city, state, country) if p]
    location_name = ", ".join(loc_parts)

    s_min = raw.get("job_min_salary")
    s_max = raw.get("job_max_salary")
    period = (raw.get("job_salary_period") or "annual").lower()
    if period in {"year", "yearly"}:
        period = "annual"

    return {
        "id": str(raw.get("job_id", "")),
        "title": (raw.get("job_title") or "").strip(),
        "company": (raw.get("employer_name") or "Unknown Employer").strip(),
        "location": location_name,
        "salary_min": float(s_min) if s_min is not None else None,
        "salary_max": float(s_max) if s_max is not None else None,
        "salary_is_predicted": False,
        "salary_currency": (
            raw.get("job_salary_currency")
            or COUNTRY_DEFAULT_CURRENCY.get(country_code, "USD")
        ),
        "salary_period": period,
        "created": raw.get("job_posted_at_datetime_utc") or "",
        "description": re.sub(r"\s+", " ", (raw.get("job_description") or "")).strip(),
        "url": raw.get("job_apply_link") or raw.get("job_google_link") or "",
    }


def dedupe_postings(postings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Remove duplicate postings by ID and normalized (title, company, location)."""
    seen_ids: set[str] = set()
    seen_keys: set[tuple[str, str, str]] = set()
    unique: list[dict[str, Any]] = []

    for p in postings:
        pid = str(p.get("id") or "").strip()
        key = (
            (p.get("title") or "").strip().lower(),
            (p.get("company") or "").strip().lower(),
            (p.get("location") or "").strip().lower(),
        )
        if pid and pid in seen_ids:
            continue
        if key[0] and key in seen_keys:
            continue
        if pid:
            seen_ids.add(pid)
        if key[0]:
            seen_keys.add(key)
        unique.append(p)

    return unique


def resolve_jobs_provider(override: Optional[str] = None) -> str:
    """Resolve which Jobs API provider to use from explicit override, JOBS_API_PROVIDER, or available keys."""
    explicit = (override or os.getenv("JOBS_API_PROVIDER", "auto")).strip().lower()
    if explicit in {"jsearch", "adzuna", "remotive", "all"}:
        return explicit

    has_jsearch = bool(os.getenv("JSEARCH_API_KEY", "").strip())
    has_adzuna = bool(os.getenv("ADZUNA_APP_ID", "").strip() and os.getenv("ADZUNA_APP_KEY", "").strip())
    if has_jsearch:
        return "jsearch"
    if has_adzuna:
        return "adzuna"
    return "remotive"


def fetch_jsearch_postings(
    query: str,
    location: str,
    country_code: str = "us",
    max_days_old: int = 30,
    results_per_page: int = 50,
    page: int = 1,
) -> dict[str, Any]:
    """Call JSearch (RapidAPI) Jobs API with retry/backoff."""
    api_key = os.getenv("JSEARCH_API_KEY", "").strip()
    if not api_key:
        return {
            "ok": False,
            "error": "Missing JSEARCH_API_KEY in environment.",
            "postings": [],
            "total_available": 0,
        }

    country = normalize_country_code(country_code)
    search_query = f"{query} in {location}".strip() if location else query
    date_posted = "week" if max_days_old <= 7 else ("month" if max_days_old <= 31 else "all")
    num_pages = max(1, min(3, (results_per_page + 9) // 10))

    is_openwebninja = api_key.startswith("ak_") or "openwebninja" in os.getenv("JSEARCH_BASE_URL", "").lower()
    if is_openwebninja:
        url = os.getenv("JSEARCH_BASE_URL", "https://api.openwebninja.com/jsearch/search").strip()
        headers = {"X-API-KEY": api_key}
    else:
        url = "https://jsearch.p.rapidapi.com/search"
        headers = {
            "x-rapidapi-key": api_key,
            "x-rapidapi-host": "jsearch.p.rapidapi.com",
        }
    params = {
        "query": search_query,
        "page": str(page),
        "num_pages": str(num_pages),
        "date_posted": date_posted,
        "country": country,
    }

    last_error = ""
    with httpx.Client(timeout=20.0) as client:
        for attempt in range(3):
            try:
                resp = client.get(url, headers=headers, params=params)
                if resp.status_code == 429 or resp.status_code >= 500:
                    last_error = f"JSearch API HTTP {resp.status_code}"
                    time.sleep(1.5 * (attempt + 1))
                    continue
                resp.raise_for_status()
                data = resp.json()
                raw_results = (data.get("data", []) or [])[:results_per_page]
                normalized = [normalize_jsearch_posting(r, country_code=country) for r in raw_results]
                return {
                    "ok": True,
                    "error": None,
                    "postings": normalized,
                    "total_available": len(normalized),
                }
            except (httpx.TimeoutException, httpx.HTTPError, ValueError) as exc:
                last_error = f"{type(exc).__name__}: {exc}"
                time.sleep(1.0 * (attempt + 1))

    return {
        "ok": False,
        "error": last_error or "Unknown JSearch API error",
        "postings": [],
        "total_available": 0,
    }


def fetch_adzuna_postings(
    query: str,
    location: str,
    country_code: str = "us",
    max_days_old: int = 30,
    results_per_page: int = 50,
    page: int = 1,
) -> dict[str, Any]:
    """Call Adzuna Jobs API with retry/backoff on rate limits and transient errors."""
    app_id = os.getenv("ADZUNA_APP_ID", "").strip()
    app_key = os.getenv("ADZUNA_APP_KEY", "").strip()
    if not app_id or not app_key:
        return {
            "ok": False,
            "error": "Missing ADZUNA_APP_ID or ADZUNA_APP_KEY in environment.",
            "postings": [],
            "total_available": 0,
        }

    country = normalize_country_code(country_code)
    url = f"https://api.adzuna.com/v1/api/jobs/{country}/search/{page}"
    params: dict[str, Any] = {
        "app_id": app_id,
        "app_key": app_key,
        "what": query,
        "results_per_page": min(max(results_per_page, 1), 50),
        "max_days_old": max(max_days_old, 1),
        "content-type": "application/json",
    }
    loc_clean = (location or "").strip()
    if loc_clean and loc_clean.lower() not in ({"remote", "anywhere", "any"} | COUNTRY_NAMES_FOR_LOCATION):
        params["where"] = loc_clean

    last_error = ""
    with httpx.Client(timeout=15.0) as client:
        for attempt in range(3):
            try:
                resp = client.get(url, params=params)
                if resp.status_code == 429 or resp.status_code >= 500:
                    last_error = f"Adzuna API HTTP {resp.status_code}"
                    time.sleep(1.5 * (attempt + 1))
                    continue
                resp.raise_for_status()
                data = resp.json()
                raw_results = data.get("results", []) or []
                normalized = [normalize_posting(r, country_code=country) for r in raw_results]
                return {
                    "ok": True,
                    "error": None,
                    "postings": normalized,
                    "total_available": int(data.get("count", len(normalized)) or len(normalized)),
                }
            except (httpx.TimeoutException, httpx.HTTPError, ValueError) as exc:
                last_error = f"{type(exc).__name__}: {exc}"
                time.sleep(1.0 * (attempt + 1))

    return {
        "ok": False,
        "error": last_error or "Unknown Adzuna API error",
        "postings": [],
        "total_available": 0,
    }


def fetch_remotive_postings(query: str, results_per_page: int = 50) -> dict[str, Any]:
    """Call Remotive public API (zero-key fallback, remote jobs)."""
    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(
                "https://remotive.com/api/remote-jobs",
                params={"search": query, "limit": min(results_per_page, 50)},
            )
        resp.raise_for_status()
        jobs = resp.json().get("jobs", []) or []
        normalized = [
            {
                "id": f"rem-{j.get('id', '')}",
                "title": (j.get("title") or "").strip(),
                "company": (j.get("company_name") or "Unknown Employer").strip(),
                "location": (j.get("candidate_required_location") or "Remote").strip(),
                "salary_min": None,
                "salary_max": None,
                "salary_is_predicted": False,
                "salary_currency": "USD",
                "salary_period": "annual",
                "created": j.get("publication_date") or "",
                "description": re.sub(r"<[^>]+>|\s+", " ", (j.get("description") or "")).strip(),
                "url": j.get("url") or "",
            }
            for j in jobs
        ]
        return {
            "ok": True,
            "error": None,
            "postings": normalized,
            "total_available": len(normalized),
        }
    except (httpx.TimeoutException, httpx.HTTPError, ValueError) as exc:
        return {
            "ok": False,
            "error": f"Remotive {type(exc).__name__}: {exc}",
            "postings": [],
            "total_available": 0,
        }


@tool("search_jobs")
def search_jobs(
    query: str,
    location: str,
    country_code: str = "us",
    max_days_old: int = 30,
    page: int = 1,
    results_per_page: int = 50,
    provider_override: Optional[str] = None,
) -> dict[str, Any]:
    """Search real job postings using the configured Jobs API provider (JSearch, Adzuna, or Remotive).

    Args:
        query: Job title or keywords to search for (e.g., 'Data Analyst').
        location: City, state, or region (e.g., 'Bangalore', 'Austin, TX').
        country_code: 2-letter ISO country code ('us', 'in', 'gb', 'ca', 'au', etc.).
        max_days_old: Maximum age of postings in days (default 30).
        page: 1-based result page number.
        results_per_page: Number of postings per page (1-50).

    Returns:
        Dictionary with 'ok', 'total_available', 'postings', and optional 'error'.
    """
    provider = resolve_jobs_provider(provider_override)
    if provider == "all":
        combined: list[dict[str, Any]] = []
        errors: list[str] = []
        tasks = []
        has_adzuna = bool(os.getenv("ADZUNA_APP_ID", "").strip() and os.getenv("ADZUNA_APP_KEY", "").strip())
        has_jsearch = bool(os.getenv("JSEARCH_API_KEY", "").strip())
        with ThreadPoolExecutor(max_workers=2) as pool:
            if has_adzuna:
                tasks.append(
                    pool.submit(
                        fetch_adzuna_postings,
                        query=query,
                        location=location,
                        country_code=country_code,
                        max_days_old=max_days_old,
                        results_per_page=results_per_page,
                        page=page,
                    )
                )
            if has_jsearch:
                tasks.append(
                    pool.submit(
                        fetch_jsearch_postings,
                        query=query,
                        location=location,
                        country_code=country_code,
                        max_days_old=max_days_old,
                        results_per_page=results_per_page,
                        page=page,
                    )
                )
            for fut in tasks:
                res = fut.result()
                combined.extend(res.get("postings") or [])
                if not res.get("ok") and res.get("error"):
                    errors.append(res["error"])
        deduped = dedupe_postings(combined)
        return {
            "ok": bool(deduped) or not errors,
            "error": "; ".join(errors) if errors and not deduped else None,
            "postings": deduped,
            "total_available": len(deduped),
        }
    if provider == "jsearch":
        return fetch_jsearch_postings(
            query=query,
            location=location,
            country_code=country_code,
            max_days_old=max_days_old,
            results_per_page=results_per_page,
            page=page,
        )
    if provider == "adzuna":
        return fetch_adzuna_postings(
            query=query,
            location=location,
            country_code=country_code,
            max_days_old=max_days_old,
            results_per_page=results_per_page,
            page=page,
        )
    return fetch_remotive_postings(query=query, results_per_page=results_per_page)
