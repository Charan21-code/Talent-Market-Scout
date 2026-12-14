"""Integration tests for LangGraph routing, HITL interrupt/resume, Send batching, and Store."""

import json
import uuid

from langchain_core.messages import AIMessage
from langgraph.store.memory import InMemoryStore
from langgraph.types import Command

from talent_scout.graph import build_graph
from talent_scout.schemas import (
    BatchExtraction,
    CampaignStrategy,
    ClarificationCheck,
    EvidenceInsight,
    HiringOutlook,
    MarketBrief,
    PostingExtraction,
    Recommendations,
    RunNotes,
    SearchPlan,
)


class _FakeStructuredRunnable:
    def __init__(self, schema):
        self.schema = schema

    def invoke(self, messages):
        text = "\n".join(str(getattr(m, "content", m)) for m in messages)

        if self.schema is ClarificationCheck:
            human_text = str(getattr(messages[-1], "content", messages[-1]))
            if "Engineer, Texas" in human_text and "User answers" not in human_text:
                return ClarificationCheck(
                    is_clear=False,
                    role="Engineer",
                    location="Texas",
                    questions=[
                        "Which engineering discipline (e.g., Software, Civil, Mechanical)?",
                        "Which city in Texas, or statewide?",
                    ],
                )
            if "User answers" in text:
                return ClarificationCheck(
                    is_clear=True,
                    role="Software Engineer",
                    location="Austin, TX",
                    questions=[],
                )
            return ClarificationCheck(
                is_clear=True,
                role="Data Analyst",
                location="Bangalore",
                seniority="Mid",
                questions=[],
            )

        if self.schema is SearchPlan:
            return SearchPlan(
                title_variants=["Data Analyst", "BI Analyst"],
                location="Bangalore",
                country_code="in",
                date_days=30,
                target_count=50,
                rationale="Primary and adjacent analyst titles.",
            )

        if self.schema is BatchExtraction:
            # Parse batch items from prompt so every posting_id is echoed back
            marker = "Postings batch:\n"
            raw_json = text.split(marker, 1)[1]
            items = json.loads(raw_json)
            return BatchExtraction(
                records=[
                    PostingExtraction(
                        posting_id=item["posting_id"],
                        skills=["SQL", "Python", "Postgres"],
                        seniority="Mid",
                        work_mode="Hybrid",
                    )
                    for item in items
                ]
            )

        if self.schema is MarketBrief:
            return MarketBrief(
                summary="Healthy demand for this role with clear skill concentration.",
                insights=[
                    EvidenceInsight(
                        finding="SQL is the most requested skill.",
                        confidence="High",
                        posting_count=25,
                        evidence_ids=["p-0", "p-1"],
                    )
                ],
                recommendations=Recommendations(
                    suggested_title="Data Analyst",
                    salary_band="INR 1,000,000 - 1,400,000 / year",
                    top_skills=["SQL", "Python", "PostgreSQL"],
                ),
                campaign_strategy=CampaignStrategy(
                    pay_transparency_note="Disclosing pay improves CTR.",
                    title_optimization="Lead with 'Data Analyst'.",
                    ad_posture="Competitive CPC bidding recommended.",
                ),
                hiring_outlook=HiringOutlook(
                    rating="Competitive",
                    reason="Steady employer demand across multiple companies.",
                ),
                run_notes=RunNotes(
                    questions_asked=[],
                    answers_given={},
                    postings_analysed=25,
                    retries_used=0,
                    assumptions=["Fake LLM test run"],
                ),
            )

        raise ValueError(f"Unexpected schema: {self.schema}")


class _FakeToolBoundLLM:
    def invoke(self, messages):
        return AIMessage(
            content="",
            tool_calls=[
                {
                    "id": "call_1",
                    "name": "search_jobs",
                    "args": {
                        "query": "Data Analyst",
                        "location": "Bangalore",
                        "country_code": "in",
                        "max_days_old": 30,
                        "page": 1,
                        "results_per_page": 50,
                    },
                }
            ],
        )


class FakeScoutLLM:
    def with_structured_output(self, schema):
        return _FakeStructuredRunnable(schema)

    def bind_tools(self, tools):
        return _FakeToolBoundLLM()


def _make_postings(n: int) -> list[dict]:
    return [
        {
            "id": f"p-{i}",
            "title": "Data Analyst",
            "company": f"Company {i}",
            "location": "Bangalore",
            "salary_min": 900000 + i * 1000,
            "salary_max": 1300000 + i * 1000,
            "salary_is_predicted": False,
            "salary_currency": "INR",
            "salary_period": "annual",
            "created": "2026-12-10T00:00:00Z",
            "description": "Looking for SQL, Python, and PostgreSQL experience.",
            "url": f"https://example.com/job/{i}",
        }
        for i in range(n)
    ]


def test_clear_request_skips_interrupt_and_completes(monkeypatch):
    monkeypatch.setattr(
        "talent_scout.nodes.search_jobs",
        type(
            "FakeTool",
            (),
            {
                "invoke": staticmethod(
                    lambda args: {"ok": True, "postings": _make_postings(25), "error": None}
                )
            },
        )(),
    )
    graph = build_graph()
    cfg = {"configurable": {"thread_id": str(uuid.uuid4()), "llm": FakeScoutLLM()}}
    res = graph.invoke(
        {"raw_request": "Data Analyst, Bangalore", "skip_plan_review": True},
        config=cfg,
    )
    assert not res.get("__interrupt__")
    assert res["request_clear"] is True
    assert res["brief_json"]["hiring_outlook"]["rating"] == "Competitive"
    assert "# Talent Market Brief:" in res["brief_markdown"]


def test_ambiguous_request_pauses_and_resumes_with_command(monkeypatch):
    monkeypatch.setattr(
        "talent_scout.nodes.search_jobs",
        type(
            "FakeTool",
            (),
            {
                "invoke": staticmethod(
                    lambda args: {"ok": True, "postings": _make_postings(20), "error": None}
                )
            },
        )(),
    )
    graph = build_graph()
    cfg = {"configurable": {"thread_id": str(uuid.uuid4()), "llm": FakeScoutLLM()}}

    paused = graph.invoke(
        {"raw_request": "Engineer, Texas", "skip_plan_review": True},
        config=cfg,
    )
    assert paused.get("__interrupt__")
    payload = paused["__interrupt__"][0].value
    assert payload["type"] == "clarification"
    assert len(payload["questions"]) == 3

    resumed = graph.invoke(
        Command(resume={"discipline": "Software Engineer", "city": "Austin, TX"}),
        config=cfg,
    )
    assert not resumed.get("__interrupt__")
    assert resumed["role"] == "Software Engineer"
    assert resumed["location"] == "Austin, TX"
    assert resumed["brief_json"] is not None


def test_broadening_retries_cap_at_two(monkeypatch):
    call_counter = {"n": 0}

    def fake_invoke(args):
        call_counter["n"] += 1
        return {"ok": True, "postings": _make_postings(3), "error": None}

    monkeypatch.setattr(
        "talent_scout.nodes.search_jobs",
        type("FakeTool", (), {"invoke": staticmethod(fake_invoke)})(),
    )
    graph = build_graph()
    cfg = {"configurable": {"thread_id": str(uuid.uuid4()), "llm": FakeScoutLLM()}}
    res = graph.invoke(
        {"raw_request": "Data Analyst, Bangalore", "skip_plan_review": True},
        config=cfg,
    )
    assert res["retry_count"] == 2
    assert call_counter["n"] == 3  # initial + 2 retries
    assert res["brief_json"] is not None


def test_large_postings_fan_out_via_send_api(monkeypatch):
    monkeypatch.setattr(
        "talent_scout.nodes.search_jobs",
        type(
            "FakeTool",
            (),
            {
                "invoke": staticmethod(
                    lambda args: {"ok": True, "postings": _make_postings(220), "error": None}
                )
            },
        )(),
    )
    graph = build_graph()
    cfg = {"configurable": {"thread_id": str(uuid.uuid4()), "llm": FakeScoutLLM()}}
    res = graph.invoke(
        {"raw_request": "Data Analyst, Bangalore", "skip_plan_review": True},
        config=cfg,
    )
    assert len(res["extracted_records"]) == 220
    assert res["analytics_summary"]["total_postings"] == 220


def test_langgraph_store_persists_currency_across_threads(monkeypatch):
    monkeypatch.setattr(
        "talent_scout.nodes.search_jobs",
        type(
            "FakeTool",
            (),
            {
                "invoke": staticmethod(
                    lambda args: {"ok": True, "postings": _make_postings(20), "error": None}
                )
            },
        )(),
    )
    store = InMemoryStore()
    graph = build_graph(store=store)

    # Run 1: user sets currency=GBP
    cfg1 = {"configurable": {"thread_id": str(uuid.uuid4()), "llm": FakeScoutLLM()}}
    res1 = graph.invoke(
        {
            "user_id": "csm_42",
            "raw_request": "Data Analyst, Bangalore",
            "currency": "GBP",
            "skip_plan_review": True,
        },
        config=cfg1,
    )
    assert res1["currency"] == "GBP"

    # Run 2: new thread_id, no currency passed -> should recall GBP from Store
    cfg2 = {"configurable": {"thread_id": str(uuid.uuid4()), "llm": FakeScoutLLM()}}
    res2 = graph.invoke(
        {
            "user_id": "csm_42",
            "raw_request": "Data Analyst, Bangalore",
            "skip_plan_review": True,
        },
        config=cfg2,
    )
    assert res2["currency"] == "GBP"


def test_missing_seniority_triggers_clarification(monkeypatch):
    class _NoSeniorityLLM(FakeScoutLLM):
        def with_structured_output(self, schema):
            if schema is ClarificationCheck:
                return type(
                    "FakeCheck",
                    (),
                    {
                        "invoke": staticmethod(
                            lambda msgs: ClarificationCheck(
                                is_clear=True,
                                role="Data Analyst",
                                location="Bangalore",
                                seniority=None,
                                questions=[],
                            )
                        )
                    },
                )()
            return super().with_structured_output(schema)

    graph = build_graph()
    cfg = {"configurable": {"thread_id": str(uuid.uuid4()), "llm": _NoSeniorityLLM()}}
    paused = graph.invoke({"raw_request": "Data Analyst, Bangalore", "skip_plan_review": True}, config=cfg)
    assert paused.get("__interrupt__")
    questions = paused["__interrupt__"][0].value["questions"]
    assert any("role level" in q.lower() for q in questions)

    # Coerces null location/role from LLM output to "" without ValidationError
    parsed = ClarificationCheck.model_validate(
        {"is_clear": False, "role": "AI Enablement Fellow", "location": None, "questions": ["Which city?"]}
    )
    assert parsed.location == ""


def test_zero_postings_generates_empty_market_brief(monkeypatch):
    monkeypatch.setattr(
        "talent_scout.nodes.search_jobs",
        type(
            "FakeTool",
            (),
            {
                "invoke": staticmethod(
                    lambda args: {"ok": True, "postings": [], "error": None}
                )
            },
        )(),
    )
    graph = build_graph()
    cfg = {"configurable": {"thread_id": str(uuid.uuid4()), "llm": FakeScoutLLM()}}
    res = graph.invoke(
        {"raw_request": "Data Analyst, Bangalore", "skip_plan_review": True},
        config=cfg,
    )
    assert res["analytics_summary"]["total_postings"] == 0
    assert res["brief_json"]["hiring_outlook"]["rating"] == "Hard to fill"
    assert res["brief_json"]["run_notes"]["postings_analysed"] == 0
    assert "0 matching postings" in res["brief_markdown"]
