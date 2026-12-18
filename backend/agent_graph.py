# agent_graph.py - draw the agent loop yourself, as a LangGraph graph
import os
from pathlib import Path
from dotenv import load_dotenv
from langchain_core.messages import SystemMessage
from langchain_groq import ChatGroq
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import START, MessagesState, StateGraph
from langgraph.prebuilt import ToolNode, tools_condition
from tools import SYSTEM_PROMPT, add_task, calculate, search_notes, today

_BASE_DIR = Path(__file__).resolve().parent
load_dotenv(_BASE_DIR.parent / ".env.local")
load_dotenv(_BASE_DIR / ".env")

tools = [search_notes, calculate, today, add_task]
_study_graph = None


def get_study_graph():
    """Build and cache the LangGraph state machine with in-memory checkpoints."""
    global _study_graph
    if _study_graph is None:
        api_key = os.getenv("GROQ_API_KEY", "").strip()
        if not api_key:
            raise RuntimeError("GROQ_API_KEY is not configured")
        llm = ChatGroq(model="openai/gpt-oss-120b", temperature=0, api_key=api_key).bind_tools(tools)

        def think(state: MessagesState):
            # Node 1: the AI reads the whole chat and decides what to do next
            reply = llm.invoke([SystemMessage(SYSTEM_PROMPT)] + state["messages"])
            return {"messages": [reply]}

        graph = StateGraph(MessagesState)
        graph.add_node("think", think)
        graph.add_node("tools", ToolNode(tools))          # Node 2: runs the tools
        graph.add_edge(START, "think")                    # always start by thinking
        graph.add_conditional_edges("think", tools_condition)  # tool? else END
        graph.add_edge("tools", "think")                  # after a tool, think again
        _study_graph = graph.compile(checkpointer=InMemorySaver())  # with memory
    return _study_graph


if __name__ == "__main__":
    study_graph = get_study_graph()
    chat = {"configurable": {"thread_id": "student-1"}}   # one memory per chat
    while True:
        question = input("\nYou: ")
        if question.lower() in ("quit", "exit"):
            break
        user_msg = {"messages": [{"role": "user", "content": question}]}
        for event in study_graph.stream(user_msg, chat, stream_mode="updates"):
            for node, update in event.items():
                last = update["messages"][-1]
                if node == "tools":
                    print(f"  👀  [tools] {last.content[:80]}")
                elif getattr(last, "tool_calls", None):
                    print("  🛠️  [think] wants:", [c["name"] for c in last.tool_calls])
                else:
                    print("Agent:", last.content)
