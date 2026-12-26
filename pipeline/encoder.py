"""
Converts candidate profiles and the JD into dense vector embeddings
using a local sentence-transformer model (no API calls, no GPU needed).
"""

import hashlib

import numpy as np
from pathlib import Path
from tqdm import tqdm
from sentence_transformers import SentenceTransformer

CACHE_DIR = Path(__file__).parent.parent / "cache"
MODEL_NAME = "all-MiniLM-L6-v2"  # fast, 384-dim, good quality, ~80MB


def load_model() -> SentenceTransformer:
    print(f"Loading embedding model: {MODEL_NAME}")
    return SentenceTransformer(MODEL_NAME)


def build_candidate_text(candidate: dict) -> str:
    """
    Converts a candidate record into a single string for embedding.
    Most important fields come first.
    """
    p = candidate["profile"]
    skills = candidate.get("skills", [])
    career = candidate.get("career_history", [])
    edu = candidate.get("education", [])
    certs = candidate.get("certifications", [])

    skills_text = ", ".join(s["name"] for s in skills)

    # Career descriptions — most important signal
    career_parts = []
    for job in career:
        career_parts.append(
            f"{job['title']} at {job['company']}: {job['description']}"
        )
    career_text = " | ".join(career_parts)

    # Education
    edu_text = " ".join(
        f"{e['degree']} in {e['field_of_study']} from {e['institution']}"
        for e in edu
    )

    # Certifications
    cert_text = " ".join(c["name"] for c in certs)

    return (
        f"{p['headline']} "
        f"Current role: {p['current_title']} at {p['current_company']} "
        f"Industry: {p['current_industry']} "
        f"Career: {career_text} "
        f"Skills: {skills_text} "
        f"{p['summary']} "
        f"Education: {edu_text} "
        f"Certifications: {cert_text}"
    )


CHUNK_WORDS = 150  # small enough to stay near the model's 256-token limit


def split_into_chunks(text: str, size: int = CHUNK_WORDS) -> list[str]:
    words = text.split()
    return [" ".join(words[i:i + size]) for i in range(0, len(words), size)] or [""]


def cache_key(texts: list[str]) -> str:
    """Changes whenever the model, chunk size or any text changes."""
    h = hashlib.sha256(f"{MODEL_NAME}|{CHUNK_WORDS}".encode())
    for t in texts:
        h.update(t.encode("utf-8"))
        h.update(b"\0")
    return h.hexdigest()[:16]


def encode_candidates(
    candidates: list[dict],
    model: SentenceTransformer,
    batch_size: int = 256,
    cache: bool = True,
) -> np.ndarray:

    print("Building candidate texts...")
    texts = [
        build_candidate_text(c)
        for c in tqdm(candidates, desc="Building texts")
    ]

    cache_path = CACHE_DIR / f"candidates_{cache_key(texts)}.npy"
    if cache and cache_path.exists():
        print(f"Loading cached embeddings from {cache_path}")
        return np.load(cache_path)

    # Embed long profiles in pieces, then average, so nothing is cut off
    chunks, counts = [], []
    for t in texts:
        parts = split_into_chunks(t)
        chunks.extend(parts)
        counts.append(len(parts))

    print(f"Encoding {len(texts):,} candidates ({len(chunks):,} chunks)...")
    chunk_vecs = model.encode(
        chunks,
        batch_size=batch_size,
        show_progress_bar=True,
        normalize_embeddings=True,
    )

    starts = np.cumsum([0] + counts[:-1])
    embeddings = np.add.reduceat(chunk_vecs, starts, axis=0)
    embeddings /= np.linalg.norm(embeddings, axis=1, keepdims=True)

    if cache:
        CACHE_DIR.mkdir(exist_ok=True)
        np.save(cache_path, embeddings)
        print(f"Cached embeddings to {cache_path}")

    return embeddings


def encode_jd(
    jd_text: str,
    model: SentenceTransformer,
    cache: bool = True,
) -> np.ndarray:

    cache_path = CACHE_DIR / f"jd_{cache_key([jd_text])}.npy"

    if cache and cache_path.exists():
        print("Loading cached JD embedding")
        return np.load(cache_path)

    embedding = model.encode(
        [jd_text],
        normalize_embeddings=True,
    )[0]

    if cache:
        CACHE_DIR.mkdir(exist_ok=True)
        np.save(cache_path, embedding)

    return embedding


def cosine_similarities(
    jd_vec: np.ndarray,
    candidate_vecs: np.ndarray,
) -> np.ndarray:
    """Fast dot product similarity (vectors are already normalized)."""
    return candidate_vecs @ jd_vec