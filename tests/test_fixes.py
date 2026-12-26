import json
import sys
import types
from datetime import date
from pathlib import Path

import numpy as np

ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(ROOT))
try:
    import sentence_transformers  # noqa: F401
except ImportError:
    sys.modules["sentence_transformers"] = types.SimpleNamespace(SentenceTransformer=object)

from pipeline import encoder
from pipeline.behavioral import score_behavioral
from pipeline.honeypot import honeypot_penalty, honeypot_flags

SAMPLE = json.loads((ROOT / "sample_candidates.json").read_text(encoding="utf-8"))


class FakeModel:
    def encode(self, texts, **kwargs):
        v = np.array([[len(t), 1.0] for t in texts])
        return v / np.linalg.norm(v, axis=1, keepdims=True)


def test_later_degree_is_not_a_honeypot():
    c = {"profile": {"years_of_experience": 10}, "redrob_signals": {},
         "education": [{"end_year": 2014}, {"end_year": 2024}]}
    assert honeypot_penalty(c) == 1.0
    assert honeypot_flags(c) == []


def test_active_today():
    c = {"redrob_signals": {"last_active_date": date.today().isoformat()}}
    assert score_behavioral(c)["activity_score"] == 1.0


def test_chunks_keep_all_words():
    text = " ".join(str(i) for i in range(400))
    assert " ".join(encoder.split_into_chunks(text)) == text


def test_cache_follows_content(tmp_path, monkeypatch):
    monkeypatch.setattr(encoder, "CACHE_DIR", tmp_path)
    a = encoder.encode_candidates(SAMPLE[:5], FakeModel())
    b = encoder.encode_candidates(SAMPLE[5:10], FakeModel())
    assert a.shape == (5, 2)
    assert not np.allclose(a, b)
    assert len(list(tmp_path.glob("*.npy"))) == 2


def test_skill_synonyms():
    from pipeline.resume_matcher import has_skill

    text = "Machine Learning, JavaScript (Basics), REST APIs"
    assert all(has_skill(text, s) for s in ["ML", "JS", "RESTful", "REST"])
    assert not has_skill(text, "Java")


def test_any_one_of():
    from pipeline.resume_matcher import has_any

    assert has_any("Built with NodeJS", "Django or Rails or Node.js")
    assert not has_any("Built with Flask", "Django or Rails")
