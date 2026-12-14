# ML Integration Specification

## 1. Goal

Connect the research model to the product through a stable, testable
inference interface. The frontend must not know how the model is
implemented.

## 2. Four-class output contract

Use this exact class order everywhere:

``` python
CLASS_LABELS = ["anger", "disgust", "joy", "sadness"]
```

Every prediction should contain: - `predicted_emotion` - `probabilities`
keyed by the four labels - `tfidf_prediction` and probabilities, when
available - `xlmr_prediction` and probabilities, when available -
`fusion_prediction` and probabilities, when both branches are
available - `model_version` - `inference_timestamp` - optional warnings

## 3. Research model details to preserve

### TF-IDF + Logistic Regression branch

-   Word features: unigrams and bigrams.
-   Character features: character n-grams 2--5.
-   Word and character feature matrices are combined with the character
    component weighted by 0.6.
-   Logistic Regression with L2 regularization, reported `C=3`.
-   The actual fitted vectorizer and classifier artifacts must be
    loaded. Do not recreate an approximate model from these notes.

### XLM-R branch

-   Model family: `FacebookAI/xlm-roberta-base`.
-   Maximum input length in reported configuration: 128 tokens.
-   Embedding layer frozen during the reported training configuration.
-   The trained model checkpoint and matching tokenizer/configuration
    must be used.

### Probability fusion

``` python
P_fused = 0.53 * P_tfidf + 0.47 * P_xlmr
```

The weights came from validation selection in the reported experiment.
Keep them configurable but default to these values for the corresponding
research model version.

## 4. Artifact requirements

The application needs the actual trained artifacts: - fitted
word/character vectorizers or equivalent serialized transformer; -
fitted Logistic Regression classifier; - XLM-R fine-tuned checkpoint; -
tokenizer files/configuration; - model metadata including class order,
max length, fusion weights, training/research version.

Do not fabricate these artifacts. If they are not in the repository or
supplied path, implement the adapter interface and mock predictor for
tests, then clearly report that real inference is not yet connected.

## 5. Input handling

-   Accept Unicode Hinglish text.
-   Preserve emojis, punctuation, repeated characters, and spelling
    variants.
-   Do not translate text.
-   Do not normalize emoji into words unless the trained pipeline
    explicitly did so.
-   Do not silently truncate without following the model's documented
    tokenization behavior.
-   Empty or whitespace-only messages should be rejected or marked
    skipped with a clear reason.

## 6. Probability validation

For each branch: - exactly four values; - finite numeric values; - each
in \[0, 1\]; - sum within a small tolerance of 1.0; - same class order.

If validation fails, mark the row as inference failed; do not repair
arbitrary output silently.

## 7. Confidence and review

The maximum class probability may be displayed as a model score, but do
not call it calibrated confidence unless calibration has been evaluated.
Use wording such as "top class probability".

A configurable review heuristic may use: - low top-class probability; -
small margin between top two classes; - TF-IDF/XLM-R disagreement.

These are workflow heuristics, not validated measures of human
ambiguity.

## 8. Batch inference

-   Process in chunks.
-   Keep a stable message ID and source row number.
-   Avoid loading model weights for each row.
-   Record per-row failures without losing successful predictions.
-   Record run-level counts: total, processed, skipped, failed.
-   Make batch processing idempotent within a run.

## 9. Model versioning

Every run must reference a model version. A version should include: -
model artifact identifier or checksum; - class order; - tokenizer/config
identifier; - fusion weights; - preprocessing version; - creation
timestamp.

## 10. Required tests

-   Fusion formula test with known vectors.
-   Class-order mapping test.
-   Probability validation tests.
-   Emoji preservation test.
-   Empty input test.
-   Batch alignment test with deliberately shuffled internal results.
-   Missing artifact behavior test.
-   Mock predictor tests that never claim to be real model output.
