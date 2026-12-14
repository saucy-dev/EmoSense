# Implementation Plan and Milestones

Implement in order. Do not jump to later milestones until the current
milestone runs and its acceptance checks pass.

## Milestone 0 --- Repository audit

Tasks: - Inspect repository and current stack. - Identify existing code,
scripts, environment setup, and tests. - Report gaps against this
specification. - Propose a file-level plan. - Do not make broad code
changes yet.

Deliverable: repository audit and implementation plan.

## Milestone 1 --- App shell and design foundation

Tasks: - Create responsive navigation and page shell. - Add design
tokens, typography, spacing, buttons, cards, tables, dialogs, and toast
patterns. - Add Overview, Explore, Trends, Topics, Review Queue,
Datasets, and Model Insights routes. - Add clearly marked demo data only
if real backend data is not connected. - Ensure all navigation works.

Acceptance: - App starts successfully. - All routes render. - Responsive
layout works on desktop and mobile. - No inert navigation controls.

## Milestone 2 --- Backend foundation

Tasks: - Create FastAPI app and health endpoint. - Configure PostgreSQL
connection and migrations. - Define dataset, analysis run, message,
prediction, and correction entities. - Add request/response schemas and
validation. - Add API error format and structured logging.

Acceptance: - Backend starts locally. - Database migrations run from a
clean database. - Health endpoint returns status. - Automated tests
cover schemas and persistence basics.

## Milestone 3 --- Dataset import

Tasks: - CSV upload endpoint. - File size and row-count limits
configurable through environment. - CSV encoding and delimiter
handling. - Column mapping for message text and optional
timestamp/source/topic/external ID. - Preview and validation report. -
Preserve raw message text and emojis. - Create dataset and analysis run
records.

Acceptance: - Valid CSV imports. - Invalid files receive useful
errors. - Empty messages are handled consistently. - Original rows can
be traced to their source row number. - Duplicate message text is not
incorrectly treated as duplicate identity.

## Milestone 4 --- ML adapter and inference

Tasks: - Implement a stable predictor interface. - Load TF-IDF and XLM-R
artifacts from configured paths. - Enforce class order: anger, disgust,
joy, sadness. - Compute fused probabilities using configured weights. -
Store model version and branch outputs. - Support batch inference. - Add
a deterministic mock predictor for tests only.

Acceptance: - Real inference works when artifacts are supplied. -
Missing artifacts produce a clear startup/configuration error or
disabled ML status. - Probability vectors validate and sum to
approximately one. - Prediction rows remain aligned with original
messages. - Tests verify fusion math and class order.

## Milestone 5 --- Dashboard analytics

Tasks: - Aggregate emotion counts and proportions. - Date-bucket
trends. - Message filters and pagination. - Dataset/run selector. -
Empty state for missing timestamps or zero predictions. - Ensure
aggregate queries respect selected run and filters.

Acceptance: - Dashboard totals match underlying prediction rows. -
Percentages sum to approximately 100% where applicable. - Date filters
are timezone-aware and documented. - No demo values appear in real-data
mode.

## Milestone 6 --- Review and model insights

Tasks: - Review queue based on transparent uncertainty/disagreement
rules. - Detail drawer with probabilities and branch predictions. -
Human correction endpoint and UI. - Model metadata/limitations view. -
CSV export of filtered predictions.

Acceptance: - Corrections preserve original prediction and record
reviewer correction separately. - Review reason is visible. - Model
output is never overwritten by human label. - Export matches active
filters.

## Milestone 7 --- Hardening

Tasks: - Security and privacy review. - File upload limits and safe file
handling. - Database indexes for common filters. - Pagination and
background jobs for large imports. - Responsive and accessibility
pass. - Docker Compose and setup documentation. - End-to-end tests.

Acceptance: - Fresh clone setup works using documented steps. - No
secrets are committed. - Core user journey passes end-to-end. - Known
limitations are documented.

## Required completion report per milestone

The AI IDE must report: 1. What was implemented. 2. Files
created/modified. 3. Commands executed. 4. Tests and results. 5. Known
limitations. 6. Exact next milestone recommendation.
