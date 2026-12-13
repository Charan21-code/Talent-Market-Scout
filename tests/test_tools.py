"""Unit tests for Jobs API tool normalization, deduplication, and error handling."""

import httpx

from talent_scout.tools import (
    dedupe_postings,
    fetch_adzuna_postings,
    fetch_jsearch_postings,
    normalize_jsearch_posting,
    normalize_posting,
    resolve_jobs_provider,
)


def test_dedupe_postings_removes_id_and_title_company_duplicates():
    raw = [
        {"id": "101", "title": "Data Analyst", "company": "Acme", "location": "Austin"},
        {"id": "101", "title": "Data Analyst", "company": "Acme", "location": "Austin"},
        {"id": "102", "title": "data analyst ", "company": "acme", "location": "austin"},
        {"id": "103", "title": "BI Analyst", "company": "Beta", "location": "Austin"},
    ]
    deduped = dedupe_postings(raw)
    assert len(deduped) == 2
    assert [p["id"] for p in deduped] == ["101", "103"]


def test_normalize_posting_handles_missing_fields():
    p = normalize_posting({"id": 999, "title": "  ML Engineer  "}, country_code="in")
    assert p["id"] == "999"
    assert p["title"] == "ML Engineer"
    assert p["company"] == "Unknown Employer"
    assert p["salary_currency"] == "INR"


def test_fetch_adzuna_missing_keys_returns_graceful_error(monkeypatch):
    monkeypatch.delenv("ADZUNA_APP_ID", raising=False)
    monkeypatch.delenv("ADZUNA_APP_KEY", raising=False)
    res = fetch_adzuna_postings("Data Analyst", "Bangalore", country_code="in")
    assert res["ok"] is False
    assert "Missing ADZUNA_APP_ID" in res["error"]
    assert res["postings"] == []


def test_fetch_adzuna_handles_timeout_gracefully(monkeypatch):
    monkeypatch.setenv("ADZUNA_APP_ID", "demo")
    monkeypatch.setenv("ADZUNA_APP_KEY", "demo")

    def fake_get(*args, **kwargs):
        raise httpx.TimeoutException("timed out")

    monkeypatch.setattr(httpx.Client, "get", fake_get)
    monkeypatch.setattr("talent_scout.tools.time.sleep", lambda _: None)

    res = fetch_adzuna_postings("Data Analyst", "Bangalore", country_code="in")
    assert res["ok"] is False
    assert "TimeoutException" in res["error"]


def test_resolve_jobs_provider_auto_and_explicit(monkeypatch):
    monkeypatch.setenv("JOBS_API_PROVIDER", "auto")
    monkeypatch.setenv("JSEARCH_API_KEY", "js-key")
    assert resolve_jobs_provider() == "jsearch"

    monkeypatch.delenv("JSEARCH_API_KEY", raising=False)
    monkeypatch.setenv("ADZUNA_APP_ID", "id")
    monkeypatch.setenv("ADZUNA_APP_KEY", "key")
    assert resolve_jobs_provider() == "adzuna"

    monkeypatch.delenv("ADZUNA_APP_ID", raising=False)
    assert resolve_jobs_provider() == "remotive"

    monkeypatch.setenv("JOBS_API_PROVIDER", "jsearch")
    assert resolve_jobs_provider() == "jsearch"


def test_normalize_jsearch_posting_and_missing_key(monkeypatch):
    p = normalize_jsearch_posting(
        {
            "job_id": "js-1",
            "job_title": "Data Analyst",
            "employer_name": "Joveo",
            "job_city": "Austin",
            "job_state": "TX",
            "job_country": "US",
            "job_min_salary": 90000,
            "job_max_salary": 115000,
            "job_salary_currency": "USD",
            "job_salary_period": "YEAR",
            "job_description": "SQL and Python",
            "job_apply_link": "https://example.com/apply",
        }
    )
    assert p["id"] == "js-1"
    assert p["company"] == "Joveo"
    assert p["location"] == "Austin, TX, US"
    assert p["salary_period"] == "annual"

    monkeypatch.delenv("JSEARCH_API_KEY", raising=False)
    res = fetch_jsearch_postings("Data Analyst", "Austin, TX")
    assert res["ok"] is False
    assert "Missing JSEARCH_API_KEY" in res["error"]
