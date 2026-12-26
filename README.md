# TalentLens AI

Ranks PDF resumes against any job description and shows why each one ranked where it did.

## Application preview

### Dashboard
![Dashboard](assets/dashboard.png)

### Ranking results
![Ranking results](assets/ranking.png)

## Features

- Upload up to 200 PDF resumes for one job description
- Skill suggestions from the job description
- Must-have and good-to-have skills, with "Django or NodeJS" style alternatives and common synonyms
- Proof line from the resume for each matched skill
- Top 3 comparison, search, adjustable weights, hidden file names and CSV export

A second, command-line pipeline (`rank.py`) ranks structured candidate datasets using embeddings, skill and career scoring, behavioural signals and honeypot detection.

## Architecture

```text
React frontend (job description, PDF resumes)
        |
FastAPI  /api/match
        |
PDF text extraction
        |
Embedding similarity + skills + experience + location
        |
Ranked list with proof lines

rank.py (command line, structured datasets):
semantic search > structured and behavioural scores > honeypot check > optional Claude re-ranking
```

## Tech stack

- Frontend: React, TypeScript, Vite, Tailwind CSS
- Backend: Python, FastAPI, pypdf
- AI: Sentence Transformers (`all-MiniLM-L6-v2`), Claude (optional, `rank.py` only)

## How the resume score works

| Part | Default weight | Meaning |
|---|---|---|
| Meaning | 50 | Similarity of resume and job description (`all-MiniLM-L6-v2`) |
| Must-have skills | 35 | Share found; 60% credit if not used in a project or job (when such a section is detected) |
| Good-to-have skills | 10 | Share found |
| Experience | 10 | Only if a minimum is set and the resume states its years |
| Location | 5 | Only if a location is entered |

Parts that do not apply are left out and the other weights are rescaled.

## Run locally

Needs Python 3.12 and Node.js. Backend (Windows):

```bash
python -m venv venv
venv\Scripts\python -m pip install -r requirements.txt
venv\Scripts\python -m uvicorn server:app --port 8000
```

On macOS or Linux, use `venv/bin/python`.

Frontend, in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

Tests: `pip install pytest`, then `python -m pytest tests`.

## Dataset ranking (command line)

```bash
python rank.py --candidates sample_candidates.json --sample --no-llm --out submission.csv
```

The original 100,000-candidate dataset is not included because of its size. To use Claude re-ranking, set `ANTHROPIC_API_KEY` and remove `--no-llm`.

## Limitations

- Ranking accuracy has not been measured yet.
- Scanned or image-only resumes are not supported.
- Skill matching depends on wording and a limited synonym list.
- "Hide names" hides file names only on screen; the score still reads the full resume.
- No login or rate limiting, so do not expose it publicly.
- It helps a person shortlist. It should not reject anyone on its own.

## Roadmap

- Measure ranking accuracy (NDCG@10)
- Saved jobs and results
- Login
- Scanned resume support
- Deployment

## Author

**Lovisha Bansal**, [GitHub](https://github.com/coderlovishabansal)

## License

Developed for the Redrob AI Hiring Challenge and shared for educational and portfolio purposes.
