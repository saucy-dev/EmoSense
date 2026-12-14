# Backend and API Specification

Use FastAPI unless the repository already has a suitable backend.

## API conventions

-   Prefix endpoints with `/api/v1`.
-   Use JSON for normal requests/responses and multipart form data for
    file upload.
-   Use consistent error responses.
-   Validate all incoming data.
-   Paginate message and run lists.
-   Use UTC timestamps in storage and ISO 8601 in API responses.
-   Never expose local filesystem paths or stack traces to clients.

## Suggested endpoints

### Health

`GET /api/v1/health` Returns service and database health. Do not claim
ML is ready unless artifacts are loaded.

### Datasets

-   `POST /api/v1/datasets` --- upload CSV and create dataset/import
    record.
-   `GET /api/v1/datasets` --- list datasets.
-   `GET /api/v1/datasets/{dataset_id}` --- dataset metadata.
-   `DELETE /api/v1/datasets/{dataset_id}` --- delete dataset and
    associated records according to retention policy.
-   `POST /api/v1/datasets/{dataset_id}/preview` --- optional
    preview/mapping workflow if upload is staged.

### Analysis runs

-   `POST /api/v1/datasets/{dataset_id}/runs` --- create analysis run.
-   `GET /api/v1/runs/{run_id}` --- run status and counts.
-   `GET /api/v1/runs/{run_id}/predictions` --- paginated predictions
    and filters.
-   `GET /api/v1/runs/{run_id}/summary` --- emotion aggregates.
-   `GET /api/v1/runs/{run_id}/trends` --- time-bucketed aggregates.
-   `GET /api/v1/runs/{run_id}/export` --- export filtered predictions.

### Message detail and review

-   `GET /api/v1/predictions/{prediction_id}` --- prediction detail.
-   `POST /api/v1/predictions/{prediction_id}/corrections` --- add human
    correction.
-   `GET /api/v1/review-queue` --- list review candidates with reason.

### Model

-   `GET /api/v1/model/info` --- model version, readiness, class labels,
    fusion configuration, limitations.
-   `POST /api/v1/predict` --- optional single-message prediction
    endpoint.

## Example prediction response

``` json
{
  "prediction_id": "uuid",
  "message_id": "uuid",
  "predicted_emotion": "joy",
  "probabilities": {
    "anger": 0.03,
    "disgust": 0.01,
    "joy": 0.91,
    "sadness": 0.05
  },
  "tfidf": {
    "predicted_emotion": "joy",
    "probabilities": {
      "anger": 0.02,
      "disgust": 0.01,
      "joy": 0.94,
      "sadness": 0.03
    }
  },
  "xlmr": {
    "predicted_emotion": "joy",
    "probabilities": {
      "anger": 0.04,
      "disgust": 0.02,
      "joy": 0.88,
      "sadness": 0.06
    }
  },
  "model_version": "configured-model-version",
  "inference_timestamp": "2026-01-01T00:00:00Z"
}
```

This is a schema example only, not a real prediction.

## CSV import contract

Required: - one column mapped to message text.

Optional: - timestamp; - source/channel; - topic/category; - external
message ID; - pseudonymous author ID.

Return a validation report with: - total rows; - valid rows; -
empty/invalid rows; - detected columns; - parsing warnings; - mapping
summary.

## Error response shape

``` json
{
  "error": {
    "code": "INVALID_CSV_MAPPING",
    "message": "Map one column to message text.",
    "details": {}
  }
}
```

## Operational requirements

-   Configure maximum upload size and row count.
-   Use safe temporary file handling.
-   Do not log message bodies by default.
-   Add database indexes for run ID, emotion, timestamp, and review
    status as justified by query patterns.
-   Use background tasks for large jobs; return a run ID and let the
    frontend poll status.
-   Add authentication before exposing user datasets to multiple users.
