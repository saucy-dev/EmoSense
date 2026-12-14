# Copy-Paste Prompts for Your AI IDE

Use one prompt at a time. Replace bracketed values only when needed.

## Prompt 1 --- Repository audit

Read `00_START_HERE.md`, `01_PRODUCT_BRIEF.md`, and `02_BUILD_RULES.md`.
Inspect the entire existing repository. Do not modify files yet. Report
the current stack, folder structure, working features, missing pieces,
startup commands, test commands, and conflicts with the product
specification. Then propose a milestone-based implementation plan with
the exact files you expect to create or modify. Ask before replacing
major dependencies or architecture.

## Prompt 2 --- UX and app shell

Read `03_UX_AND_DESIGN_SYSTEM.md` and `08_FRONTEND.md`. Implement
Milestone 1 from `05_IMPLEMENTATION_PLAN.md` using the repository's
existing stack. Build a complete responsive app shell and all specified
routes. Use realistic but explicitly labeled demo fixtures only where
needed. Do not implement fake backend behavior. Every control must work
or be clearly disabled. Run lint/type checks and report results.

## Prompt 3 --- Backend foundation

Read `04_ARCHITECTURE.md`, `07_BACKEND_AND_API.md`, and
`09_DATA_MODEL_AND_ANALYTICS.md`. Implement Milestone 2 only. Create the
API foundation, database models, migrations, schemas, health endpoint,
and tests. Preserve existing conventions. Do not implement ML inference
yet. Run tests and report changed files.

## Prompt 4 --- CSV import

Implement Milestone 3 using `07_BACKEND_AND_API.md` and
`09_DATA_MODEL_AND_ANALYTICS.md`. Build safe CSV upload, column mapping,
validation, preview, dataset creation, and row persistence. Preserve
Unicode, Hinglish spelling, punctuation, and emojis. Include tests for
malformed files, missing text columns, empty rows, timestamps, and
duplicate text. Do not start inference automatically unless the user
confirms the analysis step.

## Prompt 5 --- ML adapter

Read `06_ML_INTEGRATION.md`. Inspect the repository for actual model
artifacts before writing inference code. If artifacts exist, identify
them and verify their metadata. If they do not exist, implement only the
predictor interface, a clearly named test mock, configuration checks,
and unit tests. Never fabricate weights or claim mock output is real.
Implement the exact class order and fusion formula when both real
branches are available.

## Prompt 6 --- Batch analysis

Implement batch analysis using the ML adapter and backend run lifecycle.
Use chunked processing and background jobs for large datasets. Maintain
stable message IDs and source row alignment. Record processed, skipped,
and failed counts. Make run status observable through the API. Test
partial row failures and retry behavior.

## Prompt 7 --- Dashboard and analytics

Implement the Overview, Trends, and Explore Messages screens using real
API responses. Follow `03_UX_AND_DESIGN_SYSTEM.md` and
`09_DATA_MODEL_AND_ANALYTICS.md`. Ensure counts and percentages match
the selected run and filters. Show missing timestamp counts and dataset
volume. Do not invent topic analytics. Include loading, empty, and error
states.

## Prompt 8 --- Review queue and model insights

Implement the Review Queue and Model Insights screens. Show why each
message was selected for review. Display branch predictions and fused
probabilities only when those values exist. Human corrections must be
stored separately and must not overwrite original model output. Do not
equate emotion labels with harmful behavior.

## Prompt 9 --- Export and deletion

Implement filtered CSV export and dataset deletion. Ensure exported rows
correspond to the active filters and include model version and
prediction fields. Follow the documented retention behavior. Add tests
that verify deletion and export correctness.

## Prompt 10 --- Visual polish and accessibility

Audit the whole application against `03_UX_AND_DESIGN_SYSTEM.md`.
Improve spacing, typography, hierarchy, responsive behavior, keyboard
navigation, focus visibility, chart labels, and empty/loading/error
states. Do not add decorative complexity. Report accessibility issues
that remain.

## Prompt 11 --- Security and privacy review

Review upload handling, authorization boundaries, logs, environment
variables, dataset deletion, error messages, and exposure of message
content. Fix issues within the current architecture. Do not log raw
messages or credentials. Provide a concise threat/risk checklist and
unresolved risks.

## Prompt 12 --- Final QA

Read `10_TESTING_AND_ACCEPTANCE.md`. Run the full test suite, lint, type
checks, migrations, and production build. Execute the end-to-end
acceptance journey where tooling allows. Fix failures. Do not claim
tests passed unless you ran them. Report exact commands and results,
known limitations, and setup steps for a fresh clone.

## Prompt 13 --- Feature request template

Implement the following feature without breaking existing behavior:

Feature: \[describe feature\]

User problem: \[describe the problem\]

Expected UX: \[describe the user journey\]

Data/API changes: \[describe if known; otherwise inspect and propose\]

Constraints: - Follow `02_BUILD_RULES.md`. - Preserve existing
architecture and conventions. - Do not invent model capabilities or
data. - Add tests. - Update relevant documentation. - Implement only
this feature; do not opportunistically rewrite unrelated modules.

First inspect and propose a concise plan. Then implement after the plan
is clear.

## Prompt 14 --- Bug-fix template

Investigate this bug:

\[Paste exact error, reproduction steps, and expected behavior.\]

Do not guess at the cause. Reproduce it, inspect relevant code and logs,
identify the root cause, and explain the smallest safe fix. Add a
regression test, implement the fix, and run the relevant checks. Do not
refactor unrelated code.
