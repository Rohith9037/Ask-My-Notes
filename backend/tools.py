# tools.py - the agent's "hands": small Python functions it can use
import datetime
import os
from pathlib import Path
from ingest import query_notes

_BASE_DIR = Path(__file__).resolve().parent
_TASKS_FILE = Path("/tmp/tasks.txt") if os.getenv("VERCEL") else _BASE_DIR / "tasks.txt"

SYSTEM_PROMPT = """You are Study Buddy, a friendly study agent.
Use your tools when they help:
- search_notes for anything about the student's notes
- calculate for any maths
- today for today's date
- add_task to save a to-do for the student
Answer in simple words. Say which file and page you used."""


def search_notes(query: str) -> str:
    """Search the student's PDF notes and return the best matches."""
    pieces, metadatas = query_notes(query, top_k=3)
    found = []
    for text, info in zip(pieces, metadatas):
        source = info.get("source", "notes")
        page = info.get("page", "?")
        found.append(f"[{source} p.{page}] {text}")
    return "\n\n".join(found) or "Nothing found in the notes."


def calculate(expression: str) -> str:
    """Do maths, for example: (72 + 85 + 90) / 3"""
    if "**" in expression or not all(c in "0123456789+-*/(). " for c in expression):
        return "I can only use numbers, + - * / and brackets."
    try:
        return str(round(eval(expression), 4))
    except Exception:
        return "That maths has a mistake in it."


def today() -> str:
    """Get today's date and the day of the week."""
    return datetime.date.today().strftime("%A, %d %B %Y")


def add_task(task: str, due: str) -> str:
    """Save a study task with its due date to the to-do list."""
    with open(_TASKS_FILE, "a", encoding="utf-8") as f:
        f.write(f"- {task} (due: {due})\n")
    return f"Saved: {task} (due: {due})"
