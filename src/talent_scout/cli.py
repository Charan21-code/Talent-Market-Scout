"""Interactive CLI runner for the Talent Market Scout Agent."""

import argparse
import json
from pathlib import Path
import uuid

from langgraph.types import Command

from talent_scout.graph import build_graph


def run_cli(
    request_text: str,
    draft_jd: str | None = None,
    skip_plan_review: bool = True,
    output_dir: str | None = None,
    user_id: str = "cli_user",
) -> None:
    """Run the Talent Market Scout Agent in the terminal with HITL pause/resume."""
    graph = build_graph()
    thread_id = str(uuid.uuid4())
    config = {"configurable": {"thread_id": thread_id}}

    initial_state = {
        "user_id": user_id,
        "raw_request": request_text,
        "draft_jd": draft_jd,
        "skip_plan_review": skip_plan_review,
    }

    print(f"\n[Scout] Starting run (thread={thread_id[:8]}) for: {request_text!r}\n")
    result = graph.invoke(initial_state, config=config)

    # Handle any LangGraph interrupt() pauses (clarification and/or plan review)
    while result.get("__interrupt__"):
        interrupts = result["__interrupt__"]
        payload = interrupts[0].value if hasattr(interrupts[0], "value") else interrupts[0]
        ptype = payload.get("type") if isinstance(payload, dict) else "unknown"

        if ptype == "clarification":
            print("\n--- Clarifying Questions (HITL Pause) ---")
            questions = payload.get("questions", [])
            answers = {}
            for idx, q in enumerate(questions, 1):
                print(f"  {idx}. {q}")
                ans = input(f"  Answer {idx}: ").strip()
                answers[q] = ans
            result = graph.invoke(Command(resume=answers), config=config)

        elif ptype == "plan_review":
            print("\n--- Search Plan Review (HITL Pause) ---")
            plan = payload.get("search_plan", {})
            print(json.dumps(plan, indent=2))
            edited_titles = input(
                "Press Enter to approve, or enter comma-separated title variants: "
            ).strip()
            resume_val = (
                {"title_variants": [t.strip() for t in edited_titles.split(",") if t.strip()]}
                if edited_titles
                else {}
            )
            result = graph.invoke(Command(resume=resume_val), config=config)
        else:
            ans = input(f"\n[Pause] {payload}\nYour response: ").strip()
            result = graph.invoke(Command(resume=ans), config=config)

    print("\n--- Execution Trace ---")
    for step in result.get("execution_trace", []):
        print(f"  - {step}")

    if result.get("errors"):
        print("\n--- Warnings / Errors ---")
        for err in result["errors"]:
            print(f"  ! {err}")

    md = result.get("brief_markdown") or ""
    brief_json = result.get("brief_json") or {}
    print("\n" + md)

    if output_dir:
        out_path = Path(output_dir)
        out_path.mkdir(parents=True, exist_ok=True)
        (out_path / "brief.md").write_text(md, encoding="utf-8")
        (out_path / "brief.json").write_text(
            json.dumps(brief_json, indent=2), encoding="utf-8"
        )
        print(f"\n[Scout] Saved brief.md and brief.json to {out_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Joveo Talent Market Scout Agent CLI")
    parser.add_argument("request", nargs="?", help="Hiring request (e.g. 'Data Analyst, Bangalore')")
    parser.add_argument("--jd-file", help="Optional path to a draft job description text file")
    parser.add_argument(
        "--review-plan",
        action="store_true",
        help="Pause to review/edit the search plan before fetching postings",
    )
    parser.add_argument("--out", help="Directory to save brief.json and brief.md")
    args = parser.parse_args()

    req = args.request or input("Enter hiring request (e.g. 'Data Analyst, Bangalore'): ").strip()
    jd_text = Path(args.jd_file).read_text(encoding="utf-8") if args.jd_file else None
    run_cli(
        request_text=req,
        draft_jd=jd_text,
        skip_plan_review=not args.review_plan,
        output_dir=args.out,
    )


if __name__ == "__main__":
    main()
