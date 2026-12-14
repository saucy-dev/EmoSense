"use client";

import { ArrowRight, CheckCircle2, Clock, ListChecks, MessageSquare } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useWorkspace } from "@/components/providers/workspace-provider";
import { EmotionBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  NoticeBanner,
} from "@/components/ui/states";
import {
  apiClient,
  predictionRecordToAnalyzedMessage,
  type PredictionItemRecord,
  type RunSummaryResponse,
  type RunTrendsResponse,
} from "@/lib/api/client";
import {
  computeDailyTrends,
  computeEmotionDistribution,
} from "@/lib/demo/analytics";
import {
  EMOTION_META,
  formatCount,
  formatDateTime,
  formatPercent,
  formatShortDate,
} from "@/lib/format";
import { EMOTION_LABELS } from "@/types/emotion";

export function OverviewView() {
  const {
    isDemoMode,
    enterDemoMode,
    selectedDataset,
    selectedRun,
    activeMessages,
    selectedBackendDataset,
    selectedBackendRun,
    openMessageDetail,
  } = useWorkspace();

  const [realSummary, setRealSummary] = useState<RunSummaryResponse | null>(null);
  const [realTrends, setRealTrends] = useState<RunTrendsResponse | null>(null);
  const [realRecent, setRealRecent] = useState<PredictionItemRecord[]>([]);
  const [realReview, setRealReview] = useState<PredictionItemRecord[]>([]);
  const [loadingReal, setLoadingReal] = useState(false);
  const [realError, setRealError] = useState<string | null>(null);

  useEffect(() => {
    if (isDemoMode || !selectedBackendRun) return;
    let active = true;
    const runId = selectedBackendRun.id;

    Promise.all([
      apiClient.getRunSummary(runId),
      apiClient.getRunTrends(runId, { granularity: "day" }),
      apiClient.listRunPredictions(runId, { page: 1, pageSize: 5 }),
      apiClient.listRunPredictions(runId, {
        reviewStatus: "needs_review",
        page: 1,
        pageSize: 4,
      }),
    ])
      .then(([summary, trends, recent, review]) => {
        if (!active) return;
        setRealSummary(summary);
        setRealTrends(trends);
        setRealRecent(recent.items);
        setRealReview(review.items);
        setRealError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setRealError(
          err instanceof Error ? err.message : "Failed to load run overview."
        );
      })
      .finally(() => {
        if (active) setLoadingReal(false);
      });

    return () => {
      active = false;
    };
  }, [isDemoMode, selectedBackendRun]);

  // Real Backend Mode
  if (!isDemoMode) {
    if (!selectedBackendDataset || !selectedBackendRun) {
      return (
        <div className="space-y-6">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Overview</h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Community emotion distribution, trends, and review summary.
            </p>
          </div>
          <EmptyState
            title="No completed analysis run selected"
            description="Import a CSV dataset and start a HinEmo analysis run in Datasets & Imports, or load the clearly labeled demo data."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/datasets">
                  <Button variant="primary">Go to Datasets &amp; Imports</Button>
                </Link>
                <Button variant="secondary" onClick={enterDemoMode}>
                  Load demo data
                </Button>
              </div>
            }
          />
        </div>
      );
    }

    if (loadingReal && !realSummary) {
      return <LoadingState label="Loading analysis run overview..." />;
    }

    if (realError) {
      return <ErrorState title="Unable to load overview" message={realError} />;
    }

    if (!realSummary) {
      return <LoadingState label="Loading analysis run overview..." />;
    }

    const total = realSummary.total_predictions;
    const joyStat = realSummary.distribution.find((d) => d.emotion === "joy");
    const angerStat = realSummary.distribution.find((d) => d.emotion === "anger");
    const buckets = realTrends?.buckets ?? [];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">Overview</h1>
              <StatusBadge tone="success">Real analysis</StatusBadge>
              <StatusBadge tone="accent">{realSummary.model_version}</StatusBadge>
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {realSummary.dataset_name} ·{" "}
              {realSummary.date_range_start && realSummary.date_range_end
                ? `${formatShortDate(realSummary.date_range_start)} – ${formatShortDate(realSummary.date_range_end)}`
                : "No timestamp range"}{" "}
              · Run status: {realSummary.run_status} ·{" "}
              {formatDateTime(realSummary.completed_at ?? realSummary.started_at)}
            </p>
          </div>
          <Link href="/explore">
            <Button variant="secondary" size="sm">
              Explore messages
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </Link>
        </div>

        {realSummary.failed_count > 0 || realSummary.skipped_count > 0 ? (
          <NoticeBanner
            tone="warning"
            title="Run completeness notice"
            description={`Run processed ${formatCount(realSummary.processed_count)} of ${formatCount(realSummary.total_messages_in_run)} messages (${realSummary.skipped_count} skipped, ${realSummary.failed_count} failed).`}
          />
        ) : null}

        {!realSummary.has_topics ? (
          <NoticeBanner
            title="Topic metadata not present"
            description="This dataset has no topic column. Topic breakdowns are hidden rather than inferred."
          />
        ) : null}

        {total === 0 ? (
          <EmptyState
            title="Zero predictions in this run"
            description={
              realSummary.error_summary ??
              "This analysis run produced 0 predictions."
            }
          />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Card>
                <CardContent className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium text-[var(--text-secondary)]">
                      Messages analyzed
                    </p>
                    <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                      {formatCount(total)}
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {formatCount(realSummary.processed_count)}/
                      {formatCount(realSummary.total_messages_in_run)} in run
                    </p>
                  </div>
                  <MessageSquare
                    className="h-4 w-4 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                </CardContent>
              </Card>

              <Card>
                <CardContent className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium text-[var(--text-secondary)]">
                      Classified as Joy
                    </p>
                    <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatPercent(joyStat?.percentage ?? 0)}
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {formatCount(joyStat?.count ?? 0)} of {formatCount(total)}{" "}
                      predictions
                    </p>
                  </div>
                  <EmotionBadge emotion="joy" />
                </CardContent>
              </Card>

              <Card>
                <CardContent className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium text-[var(--text-secondary)]">
                      Classified as Anger
                    </p>
                    <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatPercent(angerStat?.percentage ?? 0)}
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {formatCount(angerStat?.count ?? 0)} of{" "}
                      {formatCount(total)} predictions
                    </p>
                  </div>
                  <EmotionBadge emotion="anger" />
                </CardContent>
              </Card>

              <Card>
                <CardContent className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium text-[var(--text-secondary)]">
                      Review queue items
                    </p>
                    <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                      {formatCount(realSummary.review_queue_count)}
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {realSummary.branch_disagreement_rate !== null
                        ? `Branch disagreement: ${formatPercent(realSummary.branch_disagreement_rate)}`
                        : "Low probability or disagreement"}
                    </p>
                  </div>
                  <ListChecks
                    className="h-4 w-4 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader
                  title="Predicted Emotion Distribution"
                  description={`Share and count across ${formatCount(total)} predictions`}
                />
                <CardContent className="space-y-4">
                  <div className="space-y-3">
                    {realSummary.distribution.map((stat) => {
                      const meta = EMOTION_META[stat.emotion];
                      return (
                        <div key={stat.emotion} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <EmotionBadge emotion={stat.emotion} />
                            <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                              {formatCount(stat.count)} (
                              {formatPercent(stat.percentage)})
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                            <div
                              className={`h-full rounded-full ${meta.barClass}`}
                              style={{
                                width: `${Math.round(stat.percentage * 100)}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader
                  title="Daily Proportion Snapshot"
                  description="UTC daily buckets (missing timestamps excluded)"
                  action={
                    <Link
                      href="/trends"
                      className="text-xs font-medium text-[var(--accent-text)] hover:underline"
                    >
                      Full trends
                    </Link>
                  }
                />
                <CardContent>
                  {buckets.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                      No valid timestamps in this dataset to compute trends.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {buckets.slice(-7).map((bucket) => (
                        <div key={bucket.bucket_start} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[var(--text-primary)]">
                              {bucket.bucket_label}
                            </span>
                            <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                              n = {bucket.total}
                            </span>
                          </div>
                          <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                            {EMOTION_LABELS.map((emotion) => {
                              const pct = bucket.percentages[emotion] * 100;
                              if (pct <= 0) return null;
                              return (
                                <div
                                  key={emotion}
                                  className={EMOTION_META[emotion].barClass}
                                  style={{ width: `${pct}%` }}
                                  title={`${EMOTION_META[emotion].label}: ${bucket.counts[emotion]} (${formatPercent(bucket.percentages[emotion])})`}
                                />
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader
                  title="Sample Predictions"
                  description="Messages ordered by original CSV row number"
                  action={
                    <Link
                      href="/explore"
                      className="text-xs font-medium text-[var(--accent-text)] hover:underline"
                    >
                      View all
                    </Link>
                  }
                />
                <div className="divide-y divide-[var(--border-subtle)]">
                  {realRecent.map((item) => (
                    <button
                      key={item.prediction_id}
                      type="button"
                      onClick={() =>
                        openMessageDetail(
                          predictionRecordToAnalyzedMessage(
                            item,
                            realSummary.dataset_id,
                            realSummary.run_id,
                            realSummary.model_version
                          )
                        )
                      }
                      className="flex w-full items-start justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-[var(--bg-subtle)]/60"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm text-[var(--text-primary)]">
                          {item.text_original}
                        </p>
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                          <span>Row #{item.source_row_number}</span>
                          <span>· {formatDateTime(item.timestamp_utc)}</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <EmotionBadge emotion={item.predicted_emotion} />
                        <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                          {formatPercent(item.top_probability, 0)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </Card>

              <Card>
                <CardHeader
                  title="Review Queue Preview"
                  description="Uncertain predictions or TF-IDF vs. XLM-R disagreements"
                  action={
                    <Link
                      href="/review"
                      className="text-xs font-medium text-[var(--accent-text)] hover:underline"
                    >
                      Open queue
                    </Link>
                  }
                />
                <div className="divide-y divide-[var(--border-subtle)]">
                  {realReview.length === 0 ? (
                    <div className="flex items-center gap-2 px-5 py-8 text-xs text-[var(--text-muted)]">
                      <CheckCircle2
                        className="h-4 w-4 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>No flagged review items in this run.</span>
                    </div>
                  ) : (
                    realReview.map((item) => (
                      <button
                        key={item.prediction_id}
                        type="button"
                        onClick={() =>
                          openMessageDetail(
                            predictionRecordToAnalyzedMessage(
                              item,
                              realSummary.dataset_id,
                              realSummary.run_id,
                              realSummary.model_version
                            )
                          )
                        }
                        className="flex w-full items-start justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-[var(--bg-subtle)]/60"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm text-[var(--text-primary)]">
                            {item.text_original}
                          </p>
                          <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                            {item.review_reason}
                          </p>
                        </div>
                        <EmotionBadge emotion={item.predicted_emotion} />
                      </button>
                    ))
                  )}
                </div>
              </Card>
            </div>
          </>
        )}
      </div>
    );
  }

  // Demo Mode (isolated fixtures)
  if (!selectedDataset || activeMessages.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Overview</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Community emotion distribution, trends, and review summary.
          </p>
        </div>
        <EmptyState
          title="No dataset selected"
          description="Import a CSV dataset in Datasets & Imports or load the clearly labeled demo dataset."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={enterDemoMode}>
                Load demo data
              </Button>
              <Link href="/datasets">
                <Button variant="secondary">Go to Datasets &amp; Imports</Button>
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const distribution = computeEmotionDistribution(activeMessages);
  const trends = computeDailyTrends(activeMessages);
  const totalMessages = activeMessages.length;
  const joyStat = distribution.find((d) => d.emotion === "joy");
  const angerStat = distribution.find((d) => d.emotion === "anger");
  const reviewItems = activeMessages.filter(
    (m) => m.reviewStatus === "needs_review"
  );
  const correctedCount = activeMessages.filter(
    (m) => m.humanCorrection !== null
  ).length;
  const recentMessages = [...activeMessages]
    .sort((a, b) => (b.timestamp ?? "").localeCompare(a.timestamp ?? ""))
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">Overview</h1>
            <StatusBadge tone="warning">Demo data</StatusBadge>
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {selectedDataset.name} ·{" "}
            {selectedDataset.dateRangeStart && selectedDataset.dateRangeEnd
              ? `${formatShortDate(selectedDataset.dateRangeStart)} – ${formatShortDate(selectedDataset.dateRangeEnd)}`
              : "No timestamp range"}{" "}
            · Last analyzed {formatDateTime(selectedDataset.lastAnalyzedAt)}
          </p>
        </div>
        <Link href="/explore">
          <Button variant="secondary" size="sm">
            Explore messages
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </Link>
      </div>

      {!selectedDataset.hasTopics ? (
        <NoticeBanner
          title="Topic metadata not present"
          description="This dataset has no topic column. Topic breakdowns are hidden rather than inferred."
        />
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Messages analyzed
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {formatCount(totalMessages)}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {selectedRun
                  ? `${formatCount(selectedRun.usablePredictions)}/${formatCount(selectedRun.totalMessages)} usable`
                  : "Run completed"}
              </p>
            </div>
            <MessageSquare
              className="h-4 w-4 text-[var(--text-muted)]"
              aria-hidden="true"
            />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Classified as Joy
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatPercent(joyStat?.percentage ?? 0)}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {formatCount(joyStat?.count ?? 0)} of {formatCount(totalMessages)}{" "}
                messages
              </p>
            </div>
            <EmotionBadge emotion="joy" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Classified as Anger
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                {formatPercent(angerStat?.percentage ?? 0)}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {formatCount(angerStat?.count ?? 0)} of{" "}
                {formatCount(totalMessages)} messages
              </p>
            </div>
            <EmotionBadge emotion="anger" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Needs human review
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                {formatCount(reviewItems.length)}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {formatCount(correctedCount)} human corrections saved
              </p>
            </div>
            <ListChecks
              className="h-4 w-4 text-[var(--text-muted)]"
              aria-hidden="true"
            />
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Predicted Emotion Distribution"
            description={`Share and count across ${formatCount(totalMessages)} demo messages`}
          />
          <CardContent className="space-y-4">
            <div className="space-y-3">
              {distribution.map((stat) => {
                const meta = EMOTION_META[stat.emotion];
                return (
                  <div key={stat.emotion} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <EmotionBadge emotion={stat.emotion} />
                      <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                        {formatCount(stat.count)} ({formatPercent(stat.percentage)})
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className={`h-full rounded-full ${meta.barClass}`}
                        style={{ width: `${Math.round(stat.percentage * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader
            title="Daily Proportion Snapshot"
            description="Stacked share by day (no interpolation on missing days)"
            action={
              <Link
                href="/trends"
                className="text-xs font-medium text-[var(--accent-text)] hover:underline"
              >
                Full trends
              </Link>
            }
          />
          <CardContent>
            <div className="space-y-3">
              {trends.map((bucket) => (
                <div key={bucket.bucketStart} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text-primary)]">
                      {bucket.bucketLabel}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                      n = {bucket.total}
                    </span>
                  </div>
                  <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    {EMOTION_LABELS.map((emotion) => {
                      const pct = bucket.percentages[emotion] * 100;
                      if (pct <= 0) return null;
                      return (
                        <div
                          key={emotion}
                          className={EMOTION_META[emotion].barClass}
                          style={{ width: `${pct}%` }}
                          title={`${EMOTION_META[emotion].label}: ${bucket.counts[emotion]} (${formatPercent(bucket.percentages[emotion])})`}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Recent Messages"
            description="Latest analyzed messages in this demo dataset"
            action={
              <Link
                href="/explore"
                className="text-xs font-medium text-[var(--accent-text)] hover:underline"
              >
                View all
              </Link>
            }
          />
          <div className="divide-y divide-[var(--border-subtle)]">
            {recentMessages.map((msg) => (
              <button
                key={msg.id}
                type="button"
                onClick={() => openMessageDetail(msg)}
                className="flex w-full items-start justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-[var(--bg-subtle)]/60"
              >
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm text-[var(--text-primary)]">
                    {msg.rawText}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {formatDateTime(msg.timestamp)}
                    </span>
                    {msg.source ? <span>· {msg.source}</span> : null}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <EmotionBadge emotion={msg.predictedEmotion} />
                  <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                    {formatPercent(msg.confidence, 0)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Review Queue Preview"
            description="Uncertain predictions or TF-IDF vs. XLM-R disagreements"
            action={
              <Link
                href="/review"
                className="text-xs font-medium text-[var(--accent-text)] hover:underline"
              >
                Open queue
              </Link>
            }
          />
          <div className="divide-y divide-[var(--border-subtle)]">
            {reviewItems.length === 0 ? (
              <div className="flex items-center gap-2 px-5 py-8 text-xs text-[var(--text-muted)]">
                <CheckCircle2
                  className="h-4 w-4 text-emerald-600"
                  aria-hidden="true"
                />
                <span>No pending review items in this dataset.</span>
              </div>
            ) : (
              reviewItems.slice(0, 4).map((msg) => (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => openMessageDetail(msg)}
                  className="flex w-full items-start justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-[var(--bg-subtle)]/60"
                >
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm text-[var(--text-primary)]">
                      {msg.rawText}
                    </p>
                    <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                      {msg.reviewReasons.includes("branch_disagreement")
                        ? `Branch disagreement (TF-IDF: ${msg.lexicalBranch?.predictedEmotion}, XLM-R: ${msg.xlmrBranch?.predictedEmotion})`
                        : `Low top probability (${formatPercent(msg.confidence)})`}
                    </p>
                  </div>
                  <EmotionBadge emotion={msg.predictedEmotion} />
                </button>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
