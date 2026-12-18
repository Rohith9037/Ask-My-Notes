# live_config.py - settings shared by both voice agents
import asyncio
import os
from pathlib import Path
from dotenv import load_dotenv
from google import genai
from google.genai import types
from tools import search_notes

_BASE_DIR = Path(__file__).resolve().parent
load_dotenv(_BASE_DIR.parent / ".env.local")
load_dotenv(_BASE_DIR / ".env")

MODEL = "gemini-4-live"
_gemini: genai.Client | None = None
_gemini_key: str = ""


def get_gemini() -> genai.Client:
    """Return a cached Gemini client configured from GEMINI_API_KEY."""
    global _gemini, _gemini_key
    load_dotenv(_BASE_DIR.parent / ".env.local", override=False)
    load_dotenv(_BASE_DIR / ".env", override=True)
    api_key = os.getenv("GEMINI_API_KEY", "").strip().strip('"').strip("'")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured")
    if _gemini is None or api_key != _gemini_key:
        _gemini = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})
        _gemini_key = api_key
    return _gemini


search_notes_tool = {
    "name": "search_notes",
    "description": "Search the student's PDF notes for a topic.",
    "parameters": {
        "type": "OBJECT",
        "properties": {"query": {"type": "STRING"}},
        "required": ["query"],
    },
}

CONFIG = {
    "response_modalities": ["AUDIO"],                     # Gemini talks back
    "system_instruction": (
        "You are Study Buddy, a friendly voice tutor. "
        "Keep answers short, like a real conversation. Use search_notes "
        "for anything about the student's notes and say which file you used."
    ),
    "tools": [{"function_declarations": [search_notes_tool]}],
    "input_audio_transcription": {},                      # text of what you said
    "output_audio_transcription": {},                     # text of what it said
}


async def answer_tool_call(session, tool_call):
    replies = []
    for fc in tool_call.function_calls:
        print(f"  🛠️  {fc.name}({fc.args})")
        if fc.name == "search_notes":
            result = await asyncio.to_thread(search_notes, **(fc.args or {}))
        else:
            result = "Unknown tool"
        replies.append(
            types.FunctionResponse(
                id=fc.id,
                name=fc.name,
                response={"result": result},
            )
        )
    await session.send_tool_response(function_responses=replies)
