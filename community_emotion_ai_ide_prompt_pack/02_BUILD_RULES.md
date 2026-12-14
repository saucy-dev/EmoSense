# Build Rules for the AI IDE

These rules apply to every implementation task.

## 1. Repository-first workflow

-   Inspect the repository before changing anything.
-   Identify the existing framework, package manager, folder structure,
    conventions, and current working features.
-   Do not replace a working stack simply because another stack is
    preferred.
-   Do not overwrite user code or configuration without explaining why.
-   Before a large change, provide a short implementation plan and list
    the files likely to change.

## 2. Incremental implementation

-   Implement one milestone at a time.
-   Keep the app runnable after each milestone.
-   Run formatting, linting, type checks, and relevant tests after
    changes.
-   Fix errors introduced by the implementation before moving on.
-   At the end of each milestone, summarize files changed, commands run,
    test results, and remaining work.

## 3. Code quality

-   Use TypeScript strict mode where applicable.
-   Avoid `any`; use explicit types and runtime validation.
-   Keep UI components small and reusable.
-   Separate presentation, API access, business logic, and ML inference.
-   Avoid giant components and duplicated data transformations.
-   Use environment variables for secrets and deployment-specific
    configuration.
-   Never commit credentials, tokens, private datasets, or model weights
    accidentally.
-   Add useful error messages and structured logs.
-   Do not silently swallow exceptions.

## 4. Data correctness

-   Validate CSV columns, row count, text values, timestamps, and
    encoding.
-   Preserve the original message text, including emojis, unless the
    user explicitly requests normalization.
-   Never silently strip emojis, punctuation, repeated characters, or
    Romanized Hindi spelling variants before inference.
-   Keep stable row identifiers so predictions can be joined back to the
    correct source row.
-   Store model version and analysis-run identifier with predictions.
-   Ensure probability vectors use the same class order everywhere:
    `["anger", "disgust", "joy", "sadness"]`.
-   Validate that probabilities are finite, between 0 and 1, and sum to
    approximately 1.
-   Do not mix predictions from different model versions in one
    aggregate without making that visible.

## 5. Research integrity

-   Treat the paper's metrics as reported research results, not a live
    guarantee.
-   Do not describe GPT-generated labels as human ground truth.
-   Do not claim statistical significance unless a suitable test has
    been run.
-   Do not imply the model has been externally validated on unrelated
    communities.
-   Do not claim that an emoji caused a prediction.
-   Make the model limitations visible in an About/Model Information
    view.

## 6. Privacy and safety

-   Assume uploaded community messages may contain personal information.
-   Do not require real names or profile links.
-   Prefer pseudonymous identifiers.
-   Do not expose message content in application logs.
-   Provide deletion controls for imported datasets and analysis runs.
-   Do not use emotion labels for automatic punishment or account
    enforcement.
-   Make human review the final decision point for moderation-related
    workflows.

## 7. UX requirements

-   Every page must have loading, empty, error, and success states as
    relevant.
-   Use accessible labels, keyboard navigation, visible focus states,
    and adequate contrast.
-   Charts need text summaries or accessible data alternatives.
-   Use tooltips for technical terms, not as a substitute for clear
    labels.
-   Do not use fake buttons or controls that do nothing.
-   Clearly label sample data as "Demo data".
-   Never show invented live metrics.

## 8. Dependency discipline

-   Prefer existing dependencies.
-   Add a new dependency only when it materially improves the
    implementation.
-   Explain why it is needed.
-   Avoid unnecessary UI libraries that duplicate the existing design
    system.
