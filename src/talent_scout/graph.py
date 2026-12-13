"""LangGraph StateGraph assembly with MemorySaver/SqliteSaver checkpointer and InMemoryStore."""

from pathlib import Path
import sqlite3
from typing import Any, Optional

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.store.base import BaseStore
from langgraph.store.memory import InMemoryStore
from langgraph.types import Send

from talent_scout.nodes import (
    aggregate_and_compute,
    broaden_search,
    clarify_user,
    extract_batch,
    fan_out_batches,
    fetch_postings,
    intake_and_load_prefs,
    plan_search,
    review_plan,
    route_after_fetch,
    route_after_intake,
    write_brief,
)
from talent_scout.state import ScoutState


def _fetch_router(state: ScoutState) -> str | list[Send]:
    """Route to broaden_search if too few postings & retries < 2; else fan out via Send."""
    decision = route_after_fetch(state)
    if decision == "broaden_search":
        return "broaden_search"
    return fan_out_batches(state)


def create_sqlite_checkpointer(db_path: str = ".scout_cache/checkpoints.db") -> Any:
    """Create a persistent SqliteSaver checkpointer for server restarts."""
    from langgraph.checkpoint.sqlite import SqliteSaver

    path = Path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), check_same_thread=False)
    return SqliteSaver(conn)


def build_graph(
    checkpointer: Optional[Any] = None,
    store: Optional[BaseStore] = None,
):
    """Build and compile the Talent Market Scout LangGraph."""
    builder = StateGraph(ScoutState)

    builder.add_node("intake_and_load_prefs", intake_and_load_prefs)
    builder.add_node("clarify_user", clarify_user)
    builder.add_node("plan_search", plan_search)
    builder.add_node("review_plan", review_plan)
    builder.add_node("fetch_postings", fetch_postings)
    builder.add_node("broaden_search", broaden_search)
    builder.add_node("extract_batch", extract_batch)
    builder.add_node("aggregate_and_compute", aggregate_and_compute)
    builder.add_node("write_brief", write_brief)

    builder.add_edge(START, "intake_and_load_prefs")
    builder.add_conditional_edges(
        "intake_and_load_prefs",
        route_after_intake,
        {"clarify_user": "clarify_user", "plan_search": "plan_search"},
    )
    builder.add_edge("clarify_user", "plan_search")
    builder.add_edge("plan_search", "review_plan")
    builder.add_edge("review_plan", "fetch_postings")

    builder.add_conditional_edges(
        "fetch_postings",
        _fetch_router,
        ["broaden_search", "extract_batch", "aggregate_and_compute"],
    )
    builder.add_edge("broaden_search", "fetch_postings")
    builder.add_edge("extract_batch", "aggregate_and_compute")
    builder.add_edge("aggregate_and_compute", "write_brief")
    builder.add_edge("write_brief", END)

    return builder.compile(
        checkpointer=checkpointer or MemorySaver(),
        store=store or InMemoryStore(),
    )
