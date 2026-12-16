# ingest.py - reads your PDFs, cuts them into small pieces
# and saves the pieces in the "notes box" (Upstash Vector)
import os
from pathlib import Path
from dotenv import load_dotenv
from pypdf import PdfReader
from upstash_vector import Index

_BASE_DIR = Path(__file__).resolve().parent
load_dotenv(_BASE_DIR.parent / ".env.local")
load_dotenv(_BASE_DIR / ".env")

_index: Index | None = None
_BATCH_SIZE = 50


def get_index() -> Index:
    """Return a cached Upstash Vector Index client."""
    global _index
    if _index is None:
        _index = Index.from_env()
    return _index


def count_pieces() -> int:
    """Return the total number of indexed note chunks in Upstash Vector."""
    info = get_index().info()
    return (info.vector_count or 0) + (info.pending_vector_count or 0)


def cut_into_pieces(text, size=800, overlap=100):
    pieces = []
    start = 0
    while start < len(text):
        pieces.append(text[start : start + size])
        start = start + size - overlap
    return pieces


def add_pdf(source, filename: str | None = None) -> int:
    """Extract text from a PDF path or binary stream and upsert chunks in batches."""
    name = os.path.basename(filename or str(source))
    reader = PdfReader(source)
    vectors = []
    for page_number, page in enumerate(reader.pages, start=1):
        text = page.extract_text() or ""
        for i, piece in enumerate(cut_into_pieces(text)):
            if piece.strip():
                vectors.append(
                    (
                        f"{name}-page{page_number}-{i}",
                        piece,
                        {"source": name, "page": page_number},
                    )
                )

    index = get_index()
    for start in range(0, len(vectors), _BATCH_SIZE):
        index.upsert(vectors=vectors[start : start + _BATCH_SIZE])

    count = len(vectors)
    print(f"Added {name}: {count} pieces")
    return count


def query_notes(question: str, top_k: int = 4) -> tuple[list[str], list[dict]]:
    """Query Upstash Vector and return matching text pieces and source metadata."""
    results = get_index().query(
        data=question,
        top_k=top_k,
        include_data=True,
        include_metadata=True,
    )
    pieces = [r.data for r in results if r.data]
    sources = [r.metadata or {} for r in results if r.data]
    return pieces, sources


# This part runs only when you type: python ingest.py
if __name__ == "__main__":
    docs_dir = _BASE_DIR / "docs"
    for file in sorted(os.listdir(docs_dir)):
        if file.lower().endswith(".pdf"):
            add_pdf(docs_dir / file, filename=file)
    print("Total pieces in the notes box:", count_pieces())
