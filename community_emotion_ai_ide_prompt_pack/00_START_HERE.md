# Community Emotion Intelligence --- AI IDE Prompt Pack

## Purpose

Build a polished, research-grounded web application that helps community
managers understand emotion patterns in Hinglish discussions. The
product analyzes messages, aggregates predictions, and helps humans
investigate changes in community conversations.

Working product name: **Community Emotion Intelligence**. Treat the name
as provisional and make it easy to change.

## How to use this pack

1.  Open your repository in your AI IDE.
2.  Give the agent `01_PRODUCT_BRIEF.md` and `02_BUILD_RULES.md` first.
3.  Ask it to inspect the existing repository and report its current
    structure before changing files.
4.  Give it `03_UX_AND_DESIGN_SYSTEM.md` and `04_ARCHITECTURE.md`.
5.  Implement one milestone at a time using `05_IMPLEMENTATION_PLAN.md`.
6.  Use `06_ML_INTEGRATION.md`, `07_BACKEND_AND_API.md`, and
    `08_FRONTEND.md` when implementing those areas.
7.  Use `09_DATA_MODEL_AND_ANALYTICS.md` for persistence and dashboard
    calculations.
8.  Finish with `10_TESTING_AND_ACCEPTANCE.md`.
9.  Use `11_AI_IDE_TASK_PROMPTS.md` as copy-paste prompts for individual
    tasks.

Do not ask the IDE to generate the entire application in one pass. Have
it inspect, plan, implement, test, and report after each milestone.

## Core product promise

Turn large volumes of Hinglish community messages into an understandable
view of: - which of four supported emotions are being expressed; - how
predicted emotion patterns change over time; - which topics or
discussion groups deserve human attention; - where model predictions are
uncertain or disagree.

## Supported emotion labels

-   Anger
-   Disgust
-   Joy
-   Sadness

## Existing research model --- facts the implementation must preserve

The research system uses two branches: - Lexical branch: word and
character TF-IDF features with Logistic Regression. - Contextual branch:
`FacebookAI/xlm-roberta-base` fine-tuned for four-class classification,
with the embedding layer frozen in the reported final configuration. -
Probability fusion: `P_fused = 0.53 * P_tfidf + 0.47 * P_xlmr`.

The reported aligned test results were: - TF-IDF: Macro-F1 0.7242,
accuracy 0.7541. - XLM-R: Macro-F1 0.7778, accuracy 0.7969. - Fusion:
Macro-F1 0.7896, accuracy 0.8096.

These are research results on the paper's dataset and label setup. Do
not present them as guaranteed live-product accuracy. The labels in the
research corpus were GPT-generated, and the human audit found notable
ambiguity, especially for Disgust.

## Important product boundaries

-   A prediction is not proof of a person's actual emotional state.
-   Do not diagnose mental health, intent, personality, toxicity, or
    abuse.
-   Anger or Disgust must never automatically trigger deletion, bans, or
    punitive moderation.
-   Show uncertainty and allow human review.
-   Do not claim causal emoji effects. Emoji experiments show predictive
    association with the dataset labels.
-   Do not invent model explanations. If token attribution is not
    implemented, say so.
-   Do not fabricate analytics when there is no uploaded or connected
    data.
-   The app must work with demo data clearly marked as demo, and real
    data only when the user imports it.

## Default technical direction

Use the existing repository's stack if it is already established and
healthy. If starting from an empty repository, use: - Frontend: Next.js,
TypeScript, Tailwind CSS, accessible component primitives. - Backend:
FastAPI, Python. - ML: PyTorch, Transformers, scikit-learn. - Database:
PostgreSQL. - Background jobs: Redis + Celery or an equivalent queue
only when needed. - Local development: Docker Compose.

The AI IDE must explain any proposed stack deviation before implementing
it.
