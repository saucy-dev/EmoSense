# Deployment Guide — Community Emotion Intelligence (EmoSense)

This guide explains how a colleague can deploy the **Next.js frontend**, **FastAPI backend**, **PostgreSQL database**, and **HinEmo ML model artifacts** after cloning `https://github.com/saucy-dev/EmoSense.git`.

---

## 1. Supply the Model Weights (Required for Real ML Inference)

The fine-tuned XLM-R checkpoint (`xlmr/model.safetensors`, ~1.11 GB) and lexical branch (`lexical_branch.joblib`, ~6.1 MB) are excluded from Git via `.gitignore` so they are never pushed to GitHub.

Before deploying the backend with `ML_ENABLED=true`, copy these files from the model owner/artifact store into the repository root:

```text
xlmr/model.safetensors
lexical_branch.joblib
```

*(Note: `xlmr/config.json`, `xlmr/tokenizer.json`, `xlmr/tokenizer_config.json`, `metadata.json`, and `metrics.json` are already included in the repository.)*

---

## 2. Option A — Full-Stack Docker Compose Deployment (Recommended)

Ideal for a single VPS/VM (4+ GB RAM recommended for CPU inference):

1. Clone the repo and place `xlmr/model.safetensors` and `lexical_branch.joblib` in the root.
2. Start PostgreSQL, FastAPI (with ML dependencies), and Next.js:
   ```bash
   INSTALL_ML=true ML_ENABLED=true docker compose up -d --build
   ```
3. Verify health:
   - Backend health: `http://<host>:8000/api/v1/health` (`ml.ready: true`, `database.connected: true`)
   - Frontend UI: `http://<host>:3000`

`docker-compose.yml` mounts `./xlmr`, `./lexical_branch.joblib`, `./metadata.json`, and `./metrics.json` read-only into `/app/model` inside the backend container.

---

## 3. Option B — Split Cloud Deployment (Vercel + Backend Container + Managed Postgres)

### PostgreSQL
- Provision a PostgreSQL 16 database (e.g., Neon, Supabase, RDS, or Railway Postgres).
- Set `DATABASE_URL="postgresql+psycopg://<user>:<pass>@<host>:5432/<db>"`.

### Backend (FastAPI + HinEmo ML)
Deploy `backend/` using [backend/Dockerfile](backend/Dockerfile) on a container host with at least **4 GB RAM** (Render, Railway, Fly.io, Cloud Run, or a VM):
- Build arg: `INSTALL_ML=true`
- Environment variables:
  - `DATABASE_URL`: PostgreSQL connection string
  - `ML_ENABLED`: `true`
  - `MODEL_DIR`: path where `xlmr/` and `lexical_branch.joblib` are mounted (e.g., `/app/model`)
  - `CORS_ORIGINS`: your deployed frontend origin (e.g., `https://your-app.vercel.app`)
- Startup command (already set in `Dockerfile`):
  `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000`

### Frontend (Next.js)
Deploy `frontend/` on **Vercel** (or via [frontend/Dockerfile](frontend/Dockerfile)):
- Root Directory: `frontend`
- Environment variable:
  - `NEXT_PUBLIC_API_BASE_URL=https://<your-backend-domain>/api/v1`

---

## 4. Security Notice

Authentication is not implemented in this version. Restrict network access or add an auth proxy/login layer before exposing user-uploaded datasets on the public internet.
