"use client";

import { ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { EmotionBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/states";
import {
  ApiError,
  apiClient,
  type SinglePredictResponse,
} from "@/lib/api/client";
import { EMOTION_META, formatDateTime, formatPercent } from "@/lib/format";
import { EMOTION_LABELS } from "@/types/emotion";

export function AnalyzeView() {
  const [text, setText] = useState("");
  const [liveMode, setLiveMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SinglePredictResponse | null>(null);
  const [showBranches, setShowBranches] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  const runPrediction = useCallback(async (input: string) => {
    if (input.trim() === "") {
      setError("Enter a message in Hindi, English, or Hinglish before analyzing.");
      setResult(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      // Submit original unmodified text (emojis, casing, Hinglish preserved)
      const data = await apiClient.predictSingle(input, controller.signal);
      if (controller.signal.aborted) return;
      setResult(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (err instanceof ApiError && err.status === 503) {
        setError(
          `Model unavailable (HTTP 503): ${err.message}. Start FastAPI with ML_ENABLED=true.`
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to reach the prediction backend."
        );
      }
      setResult(null);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  // Optional 600ms debounced live analysis
  useEffect(() => {
    if (!liveMode || text.trim() === "") return;
    const timer = window.setTimeout(() => {
      void runPrediction(text);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [liveMode, text, runPrediction]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runPrediction(text);
  };

  return (
    <div className="space-y-16">
      {/* First Viewport: Focused Text-First Analysis */}
      <section
        aria-labelledby="analyze-heading"
        className="mx-auto max-w-3xl pt-4 sm:pt-8"
      >
        <div className="space-y-3">
          <p className="font-mono text-[11px] font-medium tracking-widest text-[var(--accent)] uppercase">
            HINGLISH EMOTION INTELLIGENCE
          </p>
          <h1
            id="analyze-heading"
            className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl"
          >
            Understand the emotion behind your words.
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
            Type or paste a message, comment or text in Hindi, English or
            Hinglish. Discover how our emotion model classifies it.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-3">
          <label htmlFor="analyze-input" className="sr-only">
            Message text to analyze
          </label>
          <textarea
            id="analyze-input"
            rows={5}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Type your text, comment or message here..."
            className="w-full resize-y rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-3.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--accent)] sm:text-base"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <Button
                type="submit"
                variant="primary"
                disabled={loading}
                className="px-5 py-2.5"
              >
                {loading ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Analyzing...</span>
                  </>
                ) : (
                  <span>Analyze emotion →</span>
                )}
              </Button>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={liveMode}
                  onChange={(e) => setLiveMode(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--accent)]"
                />
                <span>Auto-analyze after 600ms</span>
              </label>
            </div>

            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              Hindi · English · Hinglish · Emojis preserved
            </span>
          </div>
        </form>

        {/* Live Prediction Output */}
        {error ? (
          <div className="mt-6">
            <ErrorState title="Analysis error" message={error} />
          </div>
        ) : null}

        {result ? (
          <div
            className="mt-6 space-y-5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5"
            aria-live="polite"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Predicted emotion
                </span>
                <EmotionBadge emotion={result.predicted_emotion} size="md" />
                {result.branch_disagreement ? (
                  <StatusBadge tone="warning">Branch disagreement</StatusBadge>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[var(--text-muted)]">
                <span>{result.model_version}</span>
                <span>·</span>
                <span>{formatDateTime(result.inference_timestamp)}</span>
              </div>
            </div>

            {/* Four-class fused probability bars */}
            <div className="space-y-2.5">
              {EMOTION_LABELS.map((label) => {
                const prob = result.probabilities[label];
                const meta = EMOTION_META[label];
                return (
                  <div key={label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)]">
                        {meta.label}
                      </span>
                      <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                        {formatPercent(prob, 2)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-sm bg-[var(--bg-canvas)]">
                      <div
                        className={`h-full ${meta.barClass}`}
                        style={{ width: `${Math.round(prob * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Expandable TF-IDF & XLM-R breakdown */}
            {result.lexical_branch && result.xlmr_branch ? (
              <div className="border-t border-[var(--border-subtle)] pt-3">
                <button
                  type="button"
                  onClick={() => setShowBranches((prev) => !prev)}
                  aria-expanded={showBranches}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                >
                  {showBranches ? (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    Model branch breakdown (0.53 TF-IDF + 0.47 XLM-R)
                  </span>
                </button>

                {showBranches ? (
                  <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {[
                      {
                        title: "Lexical branch (TF-IDF + LogReg · 0.53)",
                        branch: result.lexical_branch,
                      },
                      {
                        title: "Contextual branch (XLM-R · 0.47)",
                        branch: result.xlmr_branch,
                      },
                    ].map((item) => (
                      <div
                        key={item.title}
                        className="space-y-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--text-secondary)]">
                            {item.title}
                          </span>
                          <EmotionBadge emotion={item.branch.predicted_emotion} />
                        </div>
                        <div className="space-y-1 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                          {EMOTION_LABELS.map((lbl) => (
                            <div
                              key={lbl}
                              className="flex items-center justify-between"
                            >
                              <span>{EMOTION_META[lbl].label}</span>
                              <span>
                                {formatPercent(
                                  item.branch.probabilities[lbl],
                                  2
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            <p className="text-[11px] text-[var(--text-muted)]">
              Model probability estimates. Top-class probability is{" "}
              <span className="font-mono">
                {formatPercent(result.top_probability, 1)}
              </span>{" "}
              (margin{" "}
              <span className="font-mono">
                {formatPercent(result.top_two_margin, 1)}
              </span>
              ) — not a measure of a person&apos;s true emotional state.
            </p>
          </div>
        ) : null}
      </section>

      {/* Below the fold: concise reference sections */}
      <div className="mx-auto max-w-4xl space-y-12 border-t border-[var(--border-subtle)] pt-12">
        <section aria-labelledby="how-it-works-heading" className="space-y-4">
          <h2
            id="how-it-works-heading"
            className="text-base font-semibold text-[var(--text-primary)]"
          >
            How it works
          </h2>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
            <div className="space-y-1 border-l-2 border-[var(--border-strong)] pl-3">
              <div className="font-mono text-xs text-[var(--accent)]">01</div>
              <div className="text-sm font-medium">Raw text preserved</div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Romanized Hindi, English, mixed Hinglish, repeated characters,
                and emojis pass directly to the model without translation.
              </p>
            </div>
            <div className="space-y-1 border-l-2 border-[var(--border-strong)] pl-3">
              <div className="font-mono text-xs text-[var(--accent)]">02</div>
              <div className="text-sm font-medium">Dual-branch scoring</div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                A word/char TF-IDF classifier and a fine-tuned XLM-R transformer
                independently score all four emotion classes.
              </p>
            </div>
            <div className="space-y-1 border-l-2 border-[var(--border-strong)] pl-3">
              <div className="font-mono text-xs text-[var(--accent)]">03</div>
              <div className="text-sm font-medium">Probability fusion</div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Branch vectors combine via{" "}
                <code className="font-mono text-[11px]">
                  0.53·P_tfidf + 0.47·P_xlmr
                </code>
                , flagging low-margin or disagreeing predictions for human review.
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="categories-heading" className="space-y-4">
          <h2
            id="categories-heading"
            className="text-base font-semibold text-[var(--text-primary)]"
          >
            Four emotion categories
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {EMOTION_LABELS.map((label) => {
              const meta = EMOTION_META[label];
              return (
                <div
                  key={label}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
                >
                  <EmotionBadge emotion={label} />
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {meta.description}.
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        <section
          aria-labelledby="research-info-heading"
          className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
        >
          <div className="max-w-xl space-y-1">
            <h2
              id="research-info-heading"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Research model &amp; batch community analysis
            </h2>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Evaluated on a GPT-labeled Hinglish corpus (`metrics.json` test
              Fusion Macro-F1: 0.7636). For CSV batch analysis, trends, and
              human review workflows, open Datasets or Overview.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/datasets">
              <Button size="sm" variant="secondary">
                Import CSV dataset
              </Button>
            </Link>
            <Link href="/model-insights">
              <Button size="sm" variant="ghost">
                Research details →
              </Button>
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
