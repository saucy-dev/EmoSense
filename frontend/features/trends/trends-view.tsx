"use client";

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
import { apiClient, type RunTrendsResponse } from "@/lib/api/client";
import { computeDailyTrends } from "@/lib/demo/analytics";
import { EMOTION_META, formatCount, formatPercent } from "@/lib/format";
import { EMOTION_LABELS, type EmotionLabel } from "@/types/emotion";

export function TrendsView() {
  const {
    isDemoMode,
    enterDemoMode,
    selectedDataset,
    activeMessages,
    selectedBackendDataset,
    selectedBackendRun,
  } = useWorkspace();

  const [unit, setUnit] = useState<"percentage" | "count">("percentage");
  const [granularity, setGranularity] = useState<"day" | "week" | "month">("day");
  const [emotionFilter, setEmotionFilter] = useState<EmotionLabel | "all">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [realTrends, setRealTrends] = useState<RunTrendsResponse | null>(null);
  const [loadingReal, setLoadingReal] = useState(false);
  const [realError, setRealError] = useState<string | null>(null);

  useEffect(() => {
    if (isDemoMode || !selectedBackendRun) return;
    let active = true;
    apiClient
      .getRunTrends(selectedBackendRun.id, {
        granularity,
        emotion: emotionFilter,
        dateFrom: dateFrom ? `${dateFrom}T00:00:00Z` : undefined,
        dateTo: dateTo ? `${dateTo}T23:59:59Z` : undefined,
      })
      .then((res) => {
        if (!active) return;
        setRealTrends(res);
        setRealError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setRealError(
          err instanceof Error ? err.message : "Failed to load trends."
        );
      })
      .finally(() => {
        if (active) setLoadingReal(false);
      });
    return () => {
      active = false;
    };
  }, [isDemoMode, selectedBackendRun, granularity, emotionFilter, dateFrom, dateTo]);

  if (!isDemoMode && (!selectedBackendDataset || !selectedBackendRun)) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Emotion Trends</h1>
        </div>
        <EmptyState
          title="No analysis run selected"
          description="Import a dataset and run HinEmo analysis in Datasets & Imports, or load demo data."
          action={
            <div className="flex gap-2">
              <Link href="/datasets">
                <Button variant="primary">Go to Datasets</Button>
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

  if (isDemoMode && (!selectedDataset || activeMessages.length === 0)) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Emotion Trends</h1>
        </div>
        <EmptyState
          title="No dataset selected"
          description="Load demo data or import a dataset with valid timestamps."
          action={
            <Button variant="primary" onClick={enterDemoMode}>
              Load demo data
            </Button>
          }
        />
      </div>
    );
  }

  if (!isDemoMode && loadingReal && !realTrends) {
    return <LoadingState label="Loading emotion trends..." />;
  }

  if (!isDemoMode && realError) {
    return <ErrorState title="Unable to load trends" message={realError} />;
  }

  const demoTrends = isDemoMode ? computeDailyTrends(activeMessages) : [];
  const buckets = isDemoMode
    ? demoTrends.map((b) => ({
        bucket_label: b.bucketLabel,
        bucket_start: b.bucketStart,
        total: b.total,
        counts: b.counts,
        percentages: b.percentages,
      }))
    : realTrends?.buckets ?? [];

  const excludedMissing = isDemoMode
    ? 0
    : realTrends?.excluded_missing_timestamps ?? 0;

  const visibleEmotions =
    emotionFilter === "all" ? [...EMOTION_LABELS] : [emotionFilter];
  const maxBucketTotal = Math.max(...buckets.map((b) => b.total), 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">
              Emotion Trends
            </h1>
            {isDemoMode ? (
              <StatusBadge tone="warning">Demo data</StatusBadge>
            ) : (
              <StatusBadge tone="success">Real analysis</StatusBadge>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {isDemoMode ? selectedDataset?.name : selectedBackendDataset?.name} ·{" "}
            {granularity} buckets (UTC)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isDemoMode ? (
            <select
              aria-label="Time granularity"
              value={granularity}
              onChange={(e) =>
                setGranularity(e.target.value as "day" | "week" | "month")
              }
              className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium"
            >
              <option value="day">Daily</option>
              <option value="week">Weekly</option>
              <option value="month">Monthly</option>
            </select>
          ) : null}

          <select
            aria-label="Emotion filter"
            value={emotionFilter}
            onChange={(e) =>
              setEmotionFilter(e.target.value as EmotionLabel | "all")
            }
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="all">All emotions</option>
            {EMOTION_LABELS.map((lbl) => (
              <option key={lbl} value={lbl}>
                {EMOTION_META[lbl].label}
              </option>
            ))}
          </select>

          {!isDemoMode ? (
            <>
              <input
                type="date"
                aria-label="Start date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs"
              />
              <input
                type="date"
                aria-label="End date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs"
              />
            </>
          ) : null}

          <div
            className="inline-flex rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-0.5"
            role="group"
            aria-label="Trend unit"
          >
            <button
              type="button"
              onClick={() => setUnit("percentage")}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                unit === "percentage"
                  ? "bg-[var(--accent)] text-white"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Percentage (%)
            </button>
            <button
              type="button"
              onClick={() => setUnit("count")}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                unit === "count"
                  ? "bg-[var(--accent)] text-white"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Count
            </button>
          </div>
        </div>
      </div>

      {excludedMissing > 0 ? (
        <NoticeBanner
          tone="warning"
          title="Excluded missing timestamps"
          description={`${formatCount(excludedMissing)} predictions without a valid timestamp were excluded from time-series aggregation rather than fabricated.`}
        />
      ) : (
        <NoticeBanner
          title="Time-bucket interpretation"
          description="Percentage view is recommended when message volumes vary. Time periods with zero messages are omitted rather than interpolated."
        />
      )}

      {buckets.length === 0 ? (
        <EmptyState
          title="No timestamped predictions in range"
          description="No predictions with valid timestamps match the selected filters."
        />
      ) : (
        <>
          <Card>
            <CardHeader
              title={
                unit === "percentage"
                  ? "Emotion Share Over Time (%)"
                  : "Emotion Volume Over Time (Count)"
              }
              description="Axes start at 0. Hover bars for exact counts and shares."
            />
            <CardContent className="space-y-5">
              <div className="flex flex-wrap gap-3">
                {visibleEmotions.map((emotion) => (
                  <EmotionBadge key={emotion} emotion={emotion} />
                ))}
              </div>

              <div className="space-y-3">
                {buckets.map((bucket) => (
                  <div key={bucket.bucket_start} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)]">
                        {bucket.bucket_label}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                        Volume: {formatCount(bucket.total)}
                      </span>
                    </div>
                    <div className="flex h-4 w-full overflow-hidden rounded-md bg-[var(--bg-subtle)]">
                      {visibleEmotions.map((emotion) => {
                        const widthPct =
                          unit === "percentage"
                            ? bucket.percentages[emotion] * 100
                            : (bucket.counts[emotion] / maxBucketTotal) * 100;
                        if (widthPct <= 0) return null;
                        return (
                          <div
                            key={emotion}
                            className={EMOTION_META[emotion].barClass}
                            style={{ width: `${widthPct}%` }}
                            title={`${bucket.bucket_label} · ${EMOTION_META[emotion].label}: ${bucket.counts[emotion]} (${formatPercent(bucket.percentages[emotion])})`}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader
              title="Trend Data Table"
              description="Exact counts, percentages, and bucket denominators"
            />
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 font-semibold text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Bucket (UTC)</th>
                    <th className="px-4 py-3">Total (n)</th>
                    {visibleEmotions.map((emotion) => (
                      <th key={emotion} className="px-4 py-3">
                        {EMOTION_META[emotion].label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums">
                  {buckets.map((bucket) => (
                    <tr key={bucket.bucket_start}>
                      <td className="px-4 py-2.5 font-sans font-medium text-[var(--text-primary)]">
                        {bucket.bucket_label}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                        {bucket.total}
                      </td>
                      {visibleEmotions.map((emotion) => (
                        <td
                          key={emotion}
                          className="px-4 py-2.5 text-[var(--text-secondary)]"
                        >
                          {bucket.counts[emotion]} (
                          {formatPercent(bucket.percentages[emotion], 0)})
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
