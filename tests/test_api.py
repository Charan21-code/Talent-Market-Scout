"""Tests for FastAPI SSE endpoints, analytics evidence IDs, and INR currency filtering."""

from fastapi.testclient import TestClient

from talent_scout.analytics import compute_analytics
from talent_scout.api import app
from talent_scout.graph import build_graph
from tests.test_graph import FakeScoutLLM, _make_postings


def test_api_config_endpoint():
    client = TestClient(app)
    resp = client.get("/api/config")
    assert resp.status_code == 200
    data = resp.json()
    assert "groq" in data["providers"]
    assert "all" in data["jobs_providers"]


def test_api_scout_start_streams_sse_events(monkeypatch):
    monkeypatch.setattr(
        "talent_scout.nodes.search_jobs",
        type(
            "FakeTool",
            (),
            {"invoke": staticmethod(lambda args: {"ok": True, "postings": _make_postings(25), "error": None})},
        )(),
    )
    fake_graph = build_graph()
    monkeypatch.setattr("talent_scout.api.get_graph", lambda: fake_graph)
    monkeypatch.setattr(
        "talent_scout.api._build_config",
        lambda thread_id, **kw: {"configurable": {"thread_id": thread_id, "llm": FakeScoutLLM()}},
    )

    client = TestClient(app)
    with client.stream(
        "POST",
        "/api/scout/start",
        json={"raw_request": "Data Analyst, Bangalore", "currency": "INR", "skip_plan_review": True},
    ) as resp:
        assert resp.status_code == 200
        body = resp.read().decode("utf-8")
    assert "event: run_started" in body
    assert "event: node_update" in body
    assert "event: complete" in body

    runs_resp = client.get("/api/runs")
    assert runs_resp.status_code == 200
    runs = runs_resp.json()
    assert len(runs) >= 1
    latest_id = runs[0]["thread_id"]
    detail_resp = client.get(f"/api/runs/{latest_id}")
    assert detail_resp.status_code == 200
    assert detail_resp.json()["brief_json"] is not None

    del_resp = client.delete(f"/api/runs/{latest_id}")
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted"] is True


def test_compute_analytics_attaches_evidence_ids_and_filters_mismatched_currency():
    postings = [
        {
            "id": "in-1",
            "title": "Data Analyst",
            "company": "Acme India",
            "salary_min": 1000000,
            "salary_max": 1400000,
            "salary_currency": "INR",
            "salary_period": "annual",
            "description": "SQL and Python",
        },
        {
            "id": "us-1",
            "title": "Data Analyst",
            "company": "US Corp",
            "salary_min": 100000,
            "salary_max": 120000,
            "salary_currency": "USD",
            "salary_period": "annual",
            "description": "SQL",
        },
    ]
    extracted = [
        {"posting_id": "in-1", "skills": ["SQL", "Python"], "seniority": "Mid", "work_mode": "Hybrid"},
        {"posting_id": "us-1", "skills": ["SQL"], "seniority": "Mid", "work_mode": "Remote"},
    ]
    summary = compute_analytics(postings, extracted, target_currency="INR")
    assert summary["compensation"]["disclosed_count"] == 1
    assert summary["compensation"]["median"] == 1200000.0
    assert summary["top_employers"][0]["evidence_ids"] == ["in-1"]
    assert summary["top_titles"][0]["evidence_ids"] == ["in-1", "us-1"]
    assert summary["seniority_evidence_ids"]["Mid"] == ["in-1", "us-1"]
