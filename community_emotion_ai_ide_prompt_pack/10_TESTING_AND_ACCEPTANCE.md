# Testing Plan and Acceptance Criteria

## Unit tests

### ML

-   Fusion uses the configured weights correctly.
-   Class order is consistent.
-   Invalid probability vectors are rejected.
-   Emoji and Unicode text are preserved.
-   Empty messages are handled.
-   Branch disagreement is computed correctly.
-   Mock predictor is clearly marked and never used as a real model
    silently.

### Backend

-   CSV mapping validation.
-   CSV parsing with UTF-8 and common encoding edge cases.
-   Dataset/run lifecycle.
-   Prediction persistence and message alignment.
-   Aggregates match source prediction rows.
-   Filters and pagination.
-   Human correction does not overwrite model prediction.
-   Dataset deletion follows retention rules.

### Frontend

-   Navigation routes render.
-   Upload flow validates required mapping.
-   Loading, empty, error, and success states render.
-   Filters update results.
-   Probability chart displays the correct class values.
-   Keyboard navigation and accessible labels work.

## Integration tests

-   Upload a small fixture CSV.
-   Create an analysis run using the test predictor.
-   Poll run status.
-   Fetch predictions.
-   Fetch summary and trends.
-   Submit a human correction.
-   Export filtered results.
-   Delete the dataset and verify associated data handling.

## End-to-end acceptance journey

A user can: 1. Open the app. 2. See clearly labeled demo mode or an
empty state. 3. Upload a CSV. 4. Map a message column and optional
timestamp/topic/source columns. 5. Review validation results. 6. Start
analysis. 7. See processing progress. 8. View emotion distribution and
trends. 9. Search and filter messages. 10. Open a message and inspect
its four probabilities. 11. Correct or flag an ambiguous prediction. 12.
Export results. 13. Delete the dataset.

## Research integrity checks

-   UI does not state that predictions reveal actual feelings.
-   UI does not label anger/disgust as abuse.
-   UI does not claim the reported paper metrics are guaranteed product
    performance.
-   GPT-generated training labels are described accurately.
-   Disgust ambiguity and lack of external validation are documented.
-   Demo data is never represented as live user data.
-   Topic discovery is not claimed unless implemented.

## Performance checks

-   Large imports use background processing.
-   Message table uses pagination.
-   Model loads once per worker/process.
-   Dashboard aggregates are not recomputed inefficiently on every
    component render.
-   Add indexes based on measured query patterns.

## Definition of done

A milestone is complete only when: - implementation matches the agreed
scope; - application starts using documented commands; - relevant tests
pass; - no known critical errors remain; - changed files and limitations
are reported.
