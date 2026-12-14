# Data Model and Analytics Rules

## Suggested entities

### Dataset

-   `id`
-   `name`
-   `original_filename`
-   `created_at`
-   `row_count`
-   `status`
-   `metadata_schema`
-   `deleted_at` if soft deletion is used

### Message

-   `id`
-   `dataset_id`
-   `source_row_number`
-   `external_message_id` nullable
-   `text_original`
-   `timestamp_utc` nullable
-   `source` nullable
-   `topic` nullable
-   `author_pseudonym` nullable
-   `created_at`

Do not require a real author name.

### AnalysisRun

-   `id`
-   `dataset_id`
-   `model_version_id`
-   `status`
-   `started_at`
-   `completed_at`
-   `total_count`
-   `processed_count`
-   `skipped_count`
-   `failed_count`
-   `error_summary` nullable

### Prediction

-   `id`
-   `run_id`
-   `message_id`
-   `predicted_emotion`
-   `anger_probability`
-   `disgust_probability`
-   `joy_probability`
-   `sadness_probability`
-   `tfidf_label` nullable
-   `tfidf_probabilities` nullable JSON
-   `xlmr_label` nullable
-   `xlmr_probabilities` nullable JSON
-   `top_probability`
-   `top_two_margin`
-   `review_reason` nullable
-   `created_at`

### HumanCorrection

-   `id`
-   `prediction_id`
-   `corrected_emotion`
-   `reviewer_id` nullable
-   `notes` nullable
-   `created_at`

Never overwrite the original model prediction when a correction is
submitted.

### ModelVersion

-   `id`
-   `name`
-   `artifact_checksum`
-   `class_order`
-   `fusion_tfidf_weight`
-   `fusion_xlmr_weight`
-   `preprocessing_version`
-   `metadata`
-   `created_at`

## Analytics calculations

For a selected run and filter set: - `total_predictions` = number of
valid prediction rows. - `emotion_count[label]` = count of predictions
for that label. - `emotion_share[label]` = emotion count / total
predictions. - `review_count` = count of predictions meeting configured
review criteria or manually flagged. - `disagreement_rate` = count where
branch labels differ / count with both branch outputs.

Always return denominators and counts with percentages.

## Time series

-   Exclude messages with missing timestamps from time-bucket
    aggregation.
-   Report how many messages were excluded due to missing timestamps.
-   Use UTC storage; convert for display using the user's selected
    timezone.
-   Choose daily/weekly/monthly buckets based on date span, but show the
    selected granularity.
-   Do not fill missing time buckets with fabricated counts.
-   If displaying percentages, also provide bucket volume.

## Topic analytics

Only show topic charts if the dataset has a mapped topic/category field
or a separately implemented topic extraction feature. Do not pretend
automatic topic discovery exists when it has not been built. If topics
are supplied by CSV, label them as "Provided topic" rather than
AI-discovered topic.

## Comparisons

When comparing two periods: - show date ranges; - show message
volumes; - show absolute percentage-point change; - warn when volumes
are very small; - do not imply causal impact from an announcement
without a suitable study design.

## Data retention

-   Provide dataset deletion.
-   Delete or anonymize associated messages, predictions, corrections,
    and exports according to documented policy.
-   Avoid storing raw uploaded files indefinitely when parsed records
    are sufficient.
