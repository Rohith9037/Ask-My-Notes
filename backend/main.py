# main.py - our backend: the "waiter" between the screen and the AI
import io
import os
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from groq import Groq
from pydantic import BaseModel
from ingest import add_pdf, count_pieces, query_notes

_BASE_DIR = Path(__file__).resolve().parent
load_dotenv(_BASE_DIR.parent / ".env.local")
load_dotenv(_BASE_DIR / ".env")

_MAX_UPLOAD_BYTES = 4 * 1024 * 1024
_ai: Groq | None = None


def get_ai() -> Groq:
    """Return a cached Groq client configured from GROQ_API_KEY."""
    global _ai
    if _ai is None:
        api_key = os.getenv("GROQ_API_KEY", "").strip()
        if not api_key:
            raise HTTPException(status_code=500, detail="GROQ_API_KEY is not configured")
        _ai = Groq(api_key=api_key)
    return _ai


app = FastAPI()

# Allow our React page to talk to this backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class Question(BaseModel):
    question: str


@app.get("/")
def home():
    return {"status": "running", "pieces": count_pieces()}


@app.post("/ask")
def ask(q: Question):
    # 1. FIND the 4 pieces of your notes that match best
    pieces, sources = query_notes(q.question, top_k=4)
    if not pieces:
        return {"answer": "Not found in your notes.", "sources": []}

    # 2. ADD the pieces and the question into one message
    notes = "\n\n".join(pieces)
    prompt = f"""You are a friendly teacher. Explain the answer using ONLY these notes.
Keep your answer clear and simple, and include one short example when it helps.
If the answer is not in the notes, say "Not found in your notes."

Notes:
{notes}

Question: {q.question}"""

    # 3. ANSWER: send it all to the AI on Groq
    reply = get_ai().chat.completions.create(
        model="openai/gpt-oss-120b",
        messages=[{"role": "user", "content": prompt}],
        temperature=0.2,
    )
    answer = reply.choices[0].message.content
    return {"answer": answer, "sources": sources}


# ---------- BONUS: upload a PDF from the web page ----------
@app.post("/upload")
async def upload(file: UploadFile):
    name = os.path.basename(file.filename or "uploaded.pdf")
    if not name.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Please upload a PDF file.")

    content = await file.read()
    if len(content) > _MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="PDF must be 4 MB or smaller.")

    count = add_pdf(io.BytesIO(content), filename=name)
    return {
        "message": f"Added {name} ({count} pieces). Ask me!",
        "pieces": count_pieces(),
        "added": count,
    }


# ---------- DAY 3: the agent door ----------
from agent_langchain import ask_agent


@app.post("/agent")
def agent(q: Question):
    answer, steps = ask_agent(q.question)
    return {"answer": answer, "steps": steps}


# ---------- DAY 3: the live voice door ----------
from voice import router as voice_router

app.include_router(voice_router)
