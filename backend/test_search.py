# test_search.py - checks that the notes box finds the right pieces
from ingest import query_notes

question = input("Ask something: ")
pieces, metadatas = query_notes(question, top_k=3)

for text, info in zip(pieces, metadatas):
    print("\n---", info["source"], "| page", info["page"], "---")
    print(text[:300])
