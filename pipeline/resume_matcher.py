"""Ranks uploaded PDF resumes against any job description."""
import io
import re

import numpy as np
from pypdf import PdfReader

from pipeline.encoder import split_into_chunks

WEIGHTS = {"meaning": 0.5, "skills": 0.35, "extras": 0.1, "experience": 0.1, "location": 0.05}


def read_pdf(data: bytes) -> str:
    reader = PdfReader(io.BytesIO(data))
    lines = "\n".join(p.extract_text() or "" for p in reader.pages).splitlines()
    return "\n".join(" ".join(line.split()) for line in lines if line.strip())


HEADING = re.compile(
    r"^(education|projects?|(work )?experience|internships?|(technical )?skills|"
    r"(technical )?achievements|certifications?|relevant coursework)\b:?\s*$", re.I)


def work_lines(text: str) -> list[str]:
    """Lines under Projects, Experience or Internship headings."""
    found, inside = [], False
    for line in text.splitlines():
        heading = HEADING.match(line.strip())
        if heading:
            inside = bool(re.search("project|experience|intern", heading.group(1), re.I))
        elif inside:
            found.append(line)
    return found


def has_term(text: str, term: str) -> bool:
    """Whole-word match, so "java" does not match "javascript"."""
    return re.search(rf"(?<![\w+#]){re.escape(term.lower())}(?![\w+#])", text.lower()) is not None


# Each line lists different ways of writing the same skill
SYNONYMS = [
    {"ml", "machine learning"},
    {"ai", "artificial intelligence"},
    {"dl", "deep learning"},
    {"nlp", "natural language processing", "natural language and processing"},
    {"js", "javascript"},
    {"react", "reactjs", "react.js"},
    {"node", "nodejs", "node.js"},
    {"rest", "restful", "rest api", "rest apis", "restful apis"},
    {"dsa", "data structures and algorithms", "data structures & algorithms"},
    {"oop", "object-oriented programming", "object oriented programming"},
    {"dbms", "database management systems", "database management system"},
    {"sklearn", "scikit-learn", "scikit learn"},
    {"c++", "cpp"},
]


def has_skill(text: str, skill: str) -> bool:
    name = skill.lower()
    names = next((group for group in SYNONYMS if name in group), {name})
    return any(has_term(text, n) for n in names)


def has_any(text: str, entry: str) -> bool:
    """ "Django or NodeJS" is satisfied by either one."""
    return any(has_skill(text, s.strip()) for s in re.split(r"\s+or\s+", entry, flags=re.I) if s.strip())


def find_years(text: str) -> float | None:
    """Only trusts an explicit statement such as "3 years of experience"."""
    found = re.findall(r"(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs)(?:\s+of)?(?:\s+\w+)?\s+experience", text.lower())
    return max(map(float, found)) if found else None


def embed(text: str, model) -> np.ndarray:
    v = model.encode(split_into_chunks(text), normalize_embeddings=True).mean(axis=0)
    return v / np.linalg.norm(v)


def match_resume(text, jd_vec, model, skills, min_years, location, extras=()) -> dict:
    """Parts that cannot be judged are left out and the other weights rescaled."""
    parts = {"meaning": max(0.0, float(embed(text, model) @ jd_vec))}
    work, lines = work_lines(text), text.splitlines()
    text = " ".join(lines)
    matched = [s for s in skills if has_any(text, s)]
    bonus = [s for s in extras if has_any(text, s)]
    used = [s for s in matched if has_any(" ".join(work), s)]
    proof = {}
    for s in matched + bonus:  # prefer a line from a project or job
        line = next((x for x in work + lines if has_any(x, s)), "")
        line = re.sub(r"\S+@\S+|\+?\d[\d -]{8,}\d", "[hidden]", line)
        proof[s] = line[:160]
    years = find_years(text)
    if skills:
        # Full credit if used in a project or job, 60% if only listed.
        # No such section found means we cannot tell, so no penalty.
        credit = len(used) + 0.6 * (len(matched) - len(used)) if work else len(matched)
        parts["skills"] = credit / len(skills)
    if extras:
        parts["extras"] = len(bonus) / len(extras)
    if min_years > 0 and years is not None:
        parts["experience"] = min(years / min_years, 1.0)
    if location:
        parts["location"] = 1.0 if has_term(text, location) else 0.0
    score = sum(WEIGHTS[k] * v for k, v in parts.items()) / sum(WEIGHTS[k] for k in parts)
    return {
        "score": round(score, 4),
        "parts": {k: round(v, 4) for k, v in parts.items()},
        "matched": matched,
        "missing": [s for s in skills if s not in matched],
        "bonus": bonus,
        "used": used,
        "proof": proof,
        "years": years,
    }
