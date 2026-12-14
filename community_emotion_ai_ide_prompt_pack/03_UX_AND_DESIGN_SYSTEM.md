# UX and Design System Brief

## Product feel

Create a polished analytics workspace: calm, modern, precise, and
approachable. It should feel like a serious product analytics tool
rather than a generic admin template or a flashy AI landing page.

## Visual direction

-   Use a neutral, low-noise foundation.
-   Use one restrained accent color for primary actions and highlights.
-   Assign consistent semantic colors to the four emotion categories,
    but never rely on color alone.
-   Use generous spacing and clear typographic hierarchy.
-   Prefer subtle borders and restrained shadows.
-   Avoid excessive gradients, glassmorphism, neon colors, and
    decorative animation.
-   Support light and dark themes if the existing stack supports them
    cleanly.

## Information architecture

Primary navigation: - Overview - Explore Messages - Trends - Topics -
Review Queue - Datasets - Model Insights

Secondary: - Settings - Model information / limitations

## Overview page layout

1.  Header: page title, selected dataset, date range, last analysis
    timestamp.
2.  KPI row: messages analyzed, Joy share, Anger share, items needing
    review. Only show metrics supported by stored data.
3.  Main chart: emotion distribution.
4.  Trend chart: emotion proportions over time.
5.  Recent messages: small sample with predicted label and timestamp.
6.  Review panel: uncertain or model-disagreement examples.
7.  Data-quality notice when timestamps/topics are missing or dataset is
    too small.

## Explore Messages

-   Search message text.
-   Filter by predicted emotion.
-   Filter by source/channel/topic if those fields exist.
-   Filter by date range if valid timestamps exist.
-   Table columns: message preview, predicted emotion,
    probability/score, timestamp, source, review status.
-   Clicking a row opens a detail drawer.
-   Detail drawer shows full original message, four probabilities, model
    version, branch predictions when available, and human correction
    action.
-   Keep the original text intact, including emoji sequences.

## Emotion Trends

-   Allow count and percentage views.
-   Default to percentage when comparing time buckets with different
    message volumes.
-   Show total message volume alongside the trend.
-   Handle missing timestamps gracefully.
-   Do not interpolate missing periods as if data existed.
-   Let users select a date range and bucket size only when enough data
    supports it.

## Model Insights

Display: - TF-IDF branch prediction. - XLM-R branch prediction. - Fused
prediction. - Four-class probability vectors. - Fusion weights: 0.53
TF-IDF and 0.47 XLM-R for the reported research configuration. - Model
identifier/version and inference timestamp.

Do not fabricate token-level explanations. If attribution is added
later, label it as an approximate model attribution, not a definitive
reason.

## Review Queue

Prioritize examples using transparent rules, such as: - low maximum
class probability; - disagreement between lexical and contextual
branches; - user-flagged ambiguity; - missing/invalid input metadata.

Show why an item entered the queue. Do not label a message as harmful
merely because it is predicted as Anger or Disgust.

## Emoji Impact Lab --- optional signature feature

Allow the user to make a copy of a message and substitute or remove an
emoji, then compare model outputs. Label this as a **counterfactual
model experiment**. It shows how this model's prediction changes under
edited input; it does not prove how a human reader would interpret the
message or establish causality.

## Accessibility

-   Keyboard-operable navigation and dialogs.
-   Visible focus states.
-   Semantic headings and labels.
-   Do not encode emotion using color alone; include text labels and
    icons where useful.
-   Charts should have accessible summaries and, where practical, a data
    table.
-   Respect reduced-motion preferences.
