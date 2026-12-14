# Model Limitations and Product Copy

Use this document when writing UI labels, onboarding, reports, tooltips,
and marketing copy.

## What the model does

It predicts one of four emotion categories for an individual Hinglish
message: - Anger - Disgust - Joy - Sadness

The research architecture combines lexical TF-IDF + Logistic Regression
with contextual XLM-R probabilities.

## What the model does not establish

-   It does not know a person's actual internal emotional state.
-   It does not infer intent or diagnose mental health.
-   It does not determine whether a message violates community policy.
-   It does not reliably understand every form of sarcasm, cultural
    nuance, or conversational context.
-   It does not provide validated aspect-level emotion labels.
-   It does not prove that an emoji caused a particular interpretation.
-   It has not been shown to generalize to every platform or every
    Hinglish community.

## Dataset and evaluation caveats

The research corpus used GPT-generated emotion labels. A human
annotation audit found disagreement, with Disgust especially difficult
to distinguish from related categories. The reported test metrics should
be presented with their dataset and evaluation context. The test set was
inspected during earlier exploratory development, and the final aligned
comparison was single-seed without paired bootstrap significance
testing.

## Recommended UI copy

### Prediction label

"Predicted emotion"

### Probability panel

"Model probability estimates. These values are not a measure of a
person's true emotional state."

### Review queue

"Suggested for human review because the model output is uncertain or the
model branches disagree."

### Model information

"This model was evaluated on a specific Hinglish dataset with four
emotion labels. Performance may differ across platforms, communities,
and message types."

### Community summary

"Among the messages analyzed in this dataset, the model classified
\[X%\] as Joy."

Avoid saying "Your community feels \[emotion\]" because the data is a
sample of messages and the model predicts labels rather than directly
measuring feelings.

## Safe operational use

Use the application to summarize and explore patterns, prioritize human
investigation, and compare periods carefully. Do not use emotion
predictions as the sole basis for punitive moderation, employment,
academic, financial, or other consequential decisions.
