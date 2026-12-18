# agent_langchain.py - the same agent in a few lines, with LangChain
import os
from pathlib import Path
from dotenv import load_dotenv
from langchain.agents import create_agent
from langchain_groq import ChatGroq
from tools import SYSTEM_PROMPT, add_task, calculate, search_notes, today

_BASE_DIR = Path(__file__).resolve().parent
load_dotenv(_BASE_DIR.parent / ".env.local")
load_dotenv(_BASE_DIR / ".env")

_agent = None


def get_agent():
    """Create and cache the LangChain study agent."""
    global _agent
    if _agent is None:
        api_key = os.getenv("GROQ_API_KEY", "").strip()
        if not api_key:
            raise RuntimeError("GROQ_API_KEY is not configured")
        llm = ChatGroq(model="openai/gpt-oss-120b", temperature=0, api_key=api_key)
        _agent = create_agent(
            model=llm,
            tools=[search_notes, calculate, today, add_task],
            system_prompt=SYSTEM_PROMPT,
        )
    return _agent


def ask_agent(question: str) -> tuple[str, list[str]]:
    result = get_agent().invoke(
        {"messages": [{"role": "user", "content": question}]},
        {"recursion_limit": 14},
    )
    messages = result["messages"]
    # Collect the names of the tools the agent used, in order
    steps = [call["name"] for m in messages for call in getattr(m, "tool_calls", [])]
    return messages[-1].content, steps


if __name__ == "__main__":
    while True:
        question = input("\nYou: ")
        if question.lower() in ("quit", "exit"):
            break
        answer, steps = ask_agent(question)
        print("  🛠️  tools used:", steps or "none")
        print("Agent:", answer)
