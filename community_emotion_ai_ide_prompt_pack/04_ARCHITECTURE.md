# Technical Architecture

## Architecture principles

-   Keep the frontend independent of model implementation details.
-   Put inference behind a stable backend interface.
-   Load model artifacts once per inference worker/process, not once per
    request.
-   Persist datasets, analysis runs, and predictions.
-   Use background jobs for large CSV imports and batch inference.
-   Keep demo mode separate from real uploaded data.
-   Make model versions explicit and reproducible.

## Suggested system

``` text
Browser
  |
  v
Web frontend (Next.js / TypeScript)
  |
  v
API backend (FastAPI)
  |                 \
  |                  \--> PostgreSQL
  |
  +--> Inference service
  |      - TF-IDF vectorizer + Logistic Regression
  |      - XLM-R tokenizer + model
  |      - probability fusion
  |
  +--> Background worker / queue
         - CSV validation
         - batch inference
         - aggregation
         - exports
```

## Suggested repository layout

``` text
/
  frontend/
    app/
    components/
    features/
    lib/
    types/
  backend/
    app/
      api/
      core/
      db/
      models/
      schemas/
      services/
      workers/
    tests/
  ml/
    artifacts/
    inference/
    scripts/
    tests/
  data/
    samples/
  docs/
  docker-compose.yml
  .env.example
  README.md
```

Adapt this to the existing repository instead of forcing this exact
structure.

## Service boundaries

### Frontend

Responsible for: - navigation and page composition; - upload and mapping
UX; - filters and visualization; - polling or subscribing to analysis
status; - presenting predictions and limitations.

### API

Responsible for: - authentication if included; - dataset/run
lifecycle; - validation and authorization; - pagination and filtering; -
aggregation endpoints; - exports and human corrections.

### ML inference

Responsible for: - loading the exact model artifacts; - preserving input
text; - producing aligned branch and fused probabilities; - validating
probability outputs; - reporting model metadata.

### Worker

Responsible for: - large-file processing; - chunked inference; -
aggregate refresh; - export generation.

## Local development

Use Docker Compose only if it simplifies local setup. A typical local
stack includes frontend, backend, database, and optionally Redis/worker.
Provide health checks and persistent database volumes.

## Deployment

Do not choose a cloud provider prematurely. Keep configuration
environment-driven. Document the minimum CPU/GPU/RAM requirements only
after measuring the actual model artifacts and inference workload.

## Failure handling

-   A failed row should be recorded with a safe error code and row
    identifier.
-   A failed run should have a terminal status and an actionable error
    message.
-   Retrying a run must not create duplicate predictions without an
    explicit new run identifier.
-   If one model branch is unavailable, do not silently call the
    remaining branch's output "fusion".
