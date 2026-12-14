# Product Brief --- Community Emotion Intelligence

## 1. Product overview

Build a web application for community managers, moderators, researchers,
and product teams who need to understand emotion patterns in Hinglish
community conversations.

The application accepts user-provided message datasets (initially CSV)
and analyzes them using a four-class Hinglish emotion classifier. It
then presents message-level predictions and aggregate patterns through a
clear, exploratory dashboard.

This is an analytics and decision-support product, not an autonomous
moderation system.

## 2. Target users

### Primary: Community manager

Needs to understand whether a community is responding positively or
negatively to a product update, event, announcement, or recurring issue.

### Secondary: Researcher

Needs to inspect model outputs, compare model branches, investigate
ambiguous examples, and export reproducible analysis.

### Secondary: Moderator

Needs to find conversations that may deserve human attention without
treating emotion labels as policy violations.

## 3. Main user jobs

1.  Import a CSV containing messages and optional timestamps, source,
    author pseudonym, topic, or channel.
2.  Validate the file and preview rows before processing.
3.  Run emotion analysis.
4.  Inspect the emotion distribution for the selected dataset or date
    range.
5.  Explore trends over time.
6.  Filter messages by emotion, source, topic, and time.
7.  inspect individual predictions and their probabilities.
8.  Compare TF-IDF, XLM-R, and fused predictions where model outputs are
    available.
9.  Correct a prediction or flag an ambiguous example.
10. Export a report or filtered dataset.

## 4. MVP scope

### Must have

-   Responsive dashboard shell and navigation.
-   CSV import with mapping and validation.
-   Message table with search, filters, pagination, and emotion labels.
-   Four-class prediction display.
-   Aggregate emotion distribution.
-   Time-series trend when valid timestamps exist.
-   Dataset/run history.
-   Empty, loading, error, and processing states.
-   Clear demo-data labeling.
-   Backend API and persistent storage.
-   A clean model adapter so the trained model can be connected without
    rewriting the UI.

### Should have

-   Model-branch comparison panel.
-   Human correction workflow.
-   Export CSV.
-   Topic/category filter when the dataset provides topic metadata.

### Later, not MVP

-   Discord/Reddit integrations.
-   Live streaming ingestion.
-   Automatic topic discovery or clustering.
-   Aspect-based emotion detection.
-   Conversation-context modeling.
-   Multi-language expansion.
-   Team workspaces and advanced role-based access.

## 5. Core screens

1.  **Overview** --- selected dataset summary, emotion distribution,
    trend, recent runs, review queue.
2.  **Explore Messages** --- searchable, filterable message-level table
    and detail drawer.
3.  **Emotion Trends** --- emotion counts or proportions over time, with
    date granularity.
4.  **Topics** --- topic comparison only when topic data exists; do not
    invent topic labels.
5.  **Review Queue** --- uncertain, conflicting, or human-flagged
    predictions.
6.  **Datasets & Imports** --- upload, column mapping, validation,
    processing status, history.
7.  **Model Insights** --- branch comparison and fusion details, clearly
    marked as technical/research information.
8.  **Settings** --- model version, data retention controls, and
    application preferences.

## 6. Key metrics

-   Total messages analyzed.
-   Percentage of messages with usable predictions.
-   Emotion count and percentage by class.
-   Emotion trend by day/week, depending on date range.
-   Review queue size.
-   Human correction count.
-   Optional model disagreement rate when branch predictions are stored.

Always show the denominator and selected date range. Distinguish counts
from percentages. Do not compare datasets with different sampling or
collection methods as if they were directly equivalent.

## 7. Product language

Use language such as: - "Predicted emotion" - "Model estimate" -
"Messages classified as Joy" - "Review suggested" - "Model disagreement"

Avoid: - "The user is angry" - "This person is toxic" - "The community
is mentally unhealthy" - "The model understands exactly how people feel"

## 8. Success criteria

A first-time user should be able to upload a valid CSV, understand the
analysis status, see a meaningful dashboard, inspect individual
messages, and export results without needing developer assistance.
