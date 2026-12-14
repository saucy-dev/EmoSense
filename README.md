# Community Emotion Intelligence (HinEmo)

A research-grounded web application for analyzing four-class emotion patterns (`anger`, `disgust`, `joy`, `sadness`) in Hinglish community discussions. It combines a **Next.js + TypeScript** analytics dashboard, a **FastAPI + PostgreSQL** backend, and the exported **HinEmo** lexical-contextual fusion model (`0.53 * P_tfidf + 0.47 * P_xlmr`).

> **Important Scope Notice:** This application is an analytics and human decision-support tool, **not** an autonomous moderation system. Predictions are uncalibrated probability estimates—never proof of a person's internal emotional state, intent, mental health, or policy violations. Authentication is not yet implemented; deploy only in a trusted single-user/local environment until authentication is added.

---

## Architecture

```text
Browser (Next.js 16 / TypeScript / Tailwind CSS)
  |
  v  REST / JSON / Multipart CSV / Streaming CSV Export
FastAPI Backend (backend/app)
  |-- PostgreSQL 16 (SQLAlchemy 2.x + Alembic)
  |     datasets, messages, model_versions, analysis_runs, predictions, human_corrections
  |-- BackgroundTasks (chunked batch inference + progress tracking)
  '-- HinEmo Predictor Adapter (backend/app/ml)
        |-- Lexical branch: lexical_branch.joblib (word + char TF-IDF + LogisticRegression)
        '-- Contextual branch: xlmr/ (fine-tuned FacebookAI/xlm-roberta-base, 1.11 GB)
```

---

## Key Features

- **Staged CSV Import & Validation**: UTF-8 / UTF-16 / CP1252 decoding, delimiter sniffing, column mapping, raw Hinglish & emoji preservation (`text_original`), `source_row_number` traceability, duplicate text preservation, and invalid-timestamp reporting.
- **HinEmo Dual-Branch Inference**: Loads `lexical_branch.joblib` and `xlmr/` once per worker process, exposes `p_lex`, `p_xlmr`, and `p_fused` in canonical `["anger", "disgust", "joy", "sadness"]` order, and validates finiteness and sum-to-1.
- **Analytics Dashboard**: Overview KPIs & distribution, Explore Messages (server-side pagination, debounced search, filters, detail drawer), Emotion Trends (daily/weekly/monthly, count vs. %, missing-timestamp exclusion), Topics (CSV-provided only), and isolated Demo Mode.
- **Human Review & Model Insights**: Transparent review triggers (`low_probability`, `small_margin`, `branch_disagreement`), separate `human_corrections` persistence (never overwriting model predictions), interactive branch comparison, and `metrics.json` vs. paper-reported metrics provenance.
- **Streaming CSV Export**: `GET /api/v1/runs/{run_id}/export` streams UTF-8 CSV matching active filters.

---

## Technology Stack

- **Frontend**: Next.js 16 (App Router), React 19, TypeScript (`strict: true`), Tailwind CSS v4, `lucide-react`, `npm`.
- **Backend**: FastAPI, Pydantic v2, SQLAlchemy 2.x, Alembic, `psycopg[binary]`, Python 3.11+ (tested on Python 3.13.12).
- **ML Runtime**: PyTorch (`2.15.0+cpu`), Transformers (`5.27.1`), scikit-learn (`1.10.0`), joblib, NumPy, SciPy, safetensors.
- **Database & Infra**: PostgreSQL 16, Docker Compose.

---

## Project Structure

```text
.
├── backend/
│   ├── alembic/                  # Database migrations (0001_initial_schema, 0002_hardening_indexes)
│   ├── app/
│   │   ├── api/v1/               # FastAPI routers (system, datasets, inference)
│   │   ├── core/                 # Config, structured JSON logging, error handlers
│   │   ├── db/                   # SQLAlchemy base and session management
│   │   ├── ml/                   # HinEmo adapter, probability validation, mock predictor, registry
│   │   ├── models/               # ORM entities (Dataset, Message, AnalysisRun, Prediction, HumanCorrection, ModelVersion)
│   │   ├── schemas/              # Pydantic v2 request/response contracts
│   │   └── services/             # CSV import, analytics, inference, review & export
│   ├── tests/                    # pytest unit, integration, ML smoke, and E2E journey tests
│   ├── .env.example
│   ├── Dockerfile
│   ├── requirements.txt          # Lightweight API dependencies
│   └── requirements-ml.txt       # Heavy ML dependencies (torch, transformers, sklearn)
├── frontend/
│   ├── app/                      # 8 Next.js App Router routes + /datasets/[id]
│   ├── components/               # Layout shell, detail drawer, providers, UI primitives
│   ├── features/                 # Domain views (overview, messages, trends, topics, review, datasets, model-insights, settings)
│   ├── lib/                      # Typed API client, formatting helpers, isolated demo fixtures
│   ├── types/                    # Shared TypeScript interfaces
│   ├── .env.example
│   └── Dockerfile
├── xlmr/                         # Fine-tuned XLM-R weights (model.safetensors ~1.11 GB, gitignored)
├── lexical_branch.joblib         # Fitted TF-IDF + LogisticRegression branch (gitignored)
├── metadata.json                 # Exported model settings and provenance notes
├── metrics.json                  # Reproduced offline validation/test metrics
├── inference.py                  # Original standalone reference predictor
└── docker-compose.yml            # PostgreSQL + FastAPI + Next.js stack
```

---

## Model Artifact Setup (Without Committing Weights)

The `.gitignore` excludes `*.safetensors`, `*.joblib`, and `*.npz` so the ~1.11 GB XLM-R checkpoint is never committed to Git.

Place the exported model artifacts in the repository root (or set `MODEL_DIR` to their directory):
- `lexical_branch.joblib`
- `xlmr/config.json`, `xlmr/model.safetensors`, `xlmr/tokenizer.json`, `xlmr/tokenizer_config.json`
- `metadata.json`, `metrics.json`

**Hardware Requirements**:
- **CPU inference**: ~2–4 GB RAM (1.11 GB model weights + runtime); ~9–14s cold load, ~35–45ms per message on modern multi-core CPU.
- **GPU inference (optional)**: Install a CUDA-enabled PyTorch wheel in `ml/.venv` if an NVIDIA GPU is available; `HinEmoPredictorAdapter` selects `cuda` automatically when `torch.cuda.is_available()` is true and falls back to `cpu` otherwise.

---

## Fresh-Clone Local Setup (Without Docker for App Processes)

### 1. Start PostgreSQL
```powershell
docker compose up -d postgres
```

### 2. Backend & Migrations
```powershell
cd backend
copy .env.example .env
# Lightweight API environment:
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\alembic.exe upgrade head
```

To run **real HinEmo ML inference**, create the ML environment (`ml/.venv`) with `requirements-ml.txt`:
```powershell
cd ..
python -m venv ml\.venv
ml\.venv\Scripts\pip.exe install -r backend\requirements.txt -r backend\requirements-ml.txt
```

Start FastAPI (set `ML_ENABLED=true` when using `ml/.venv`):
```powershell
cd backend
$env:ML_ENABLED = "true"
..\ml\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### 3. Frontend
```powershell
cd frontend
copy .env.example .env.local
npm install
npm run dev
```
Open `http://localhost:3000`.

---

## Docker Compose Full-Stack Setup

`docker-compose.yml` mounts `./xlmr`, `./lexical_branch.joblib`, `./metadata.json`, and `./metrics.json` read-only into `/app/model` so the 1.11 GB weights are never copied into Docker build contexts.

```powershell
# Lightweight API + PostgreSQL + Frontend (ML_ENABLED=false)
docker compose up --build

# With real ML dependencies baked into the backend image:
$env:INSTALL_ML = "true"
$env:ML_ENABLED = "true"
docker compose up --build
```

---

## Running Tests & Checks

```powershell
# Backend unit, integration, CSV, analytics, review/export & E2E tests (uses isolated temp SQLite + mock predictor)
cd backend
.\.venv\Scripts\pytest.exe -v

# Real HinEmo ML artifact loading & inference smoke test
..\ml\.venv\Scripts\pytest.exe -v -s tests/test_ml_real_smoke.py

# Frontend TypeScript, ESLint, and production build
cd ..\frontend
npx tsc --noEmit
npm run lint
npm run build
```

---

## API Summary (`/api/v1`)

- `GET /health` — API, database connectivity, and ML readiness status.
- `GET /model/info` — Model metadata, `metrics.json`, paper-reported metrics, provenance, and limitations.
- `POST /predict` — Single-message Hinglish prediction (`p_lex`, `p_xlmr`, `p_fused`).
- `POST /datasets` / `POST /datasets/{id}/preview` / `POST /datasets/{id}/confirm` — Staged CSV upload, validation, and import.
- `GET /datasets` / `GET /datasets/{id}` / `DELETE /datasets/{id}` — Dataset listing, details, and cascade deletion.
- `POST /datasets/{id}/runs` / `GET /datasets/{id}/runs` / `GET /runs/{id}` — Start batch analysis (sync or background), list runs, poll progress.
- `GET /runs/{id}/summary` / `GET /runs/{id}/trends` / `GET /runs/{id}/predictions` / `GET /runs/{id}/export` — Aggregates, UTC trends, filtered pagination, and streaming CSV export.
- `GET /predictions/{id}` / `POST /predictions/{id}/corrections` — Prediction detail and separate human correction persistence.

---

## Known Limitations & Deployment Considerations

- **No Authentication**: Suitable only for trusted local/single-user environments until authentication and per-workspace authorization are added.
- **Background Jobs**: Uses FastAPI `BackgroundTasks` with chunked DB commits (`UniqueConstraint` on `(run_id, message_id)`). For multi-worker horizontal scaling or very large queues, move chunk execution to Redis + Celery/RQ.
- **Research Corpus Caveats**: Training labels were GPT-generated; human audit noted ambiguity (especially for `disgust`); test split had prior exploratory exposure; exported `metrics.json` (`0.7636` test Macro-F1) differs from the paper's reported score (`0.7896`) and neither is a live accuracy guarantee.
