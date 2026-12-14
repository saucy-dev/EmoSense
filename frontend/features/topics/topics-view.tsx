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
import { apiClient, type RunSummaryResponse } from "@/lib/api/client";
import { computeTopicBreakdowns } from "@/lib/demo/analytics";
import { EMOTION_META, formatCount, formatPercent } from "@/lib/format";
import { EMOTION_LABELS } from "@/types/emotion";

export function TopicsView() {
  const {
    isDemoMode,
    enterDemoMode,
    selectedDataset,
    activeMessages,
    selectedBackendDataset,
    selectedBackendRun,
  } = useWorkspace();

  const [realSummary, setRealSummary] = useState<RunSummaryResponse | null>(null);
  const [loadingReal, setLoadingReal] = useState(false);
  const [realError, setRealError] = useState<string | null>(null);

  useEffect(() => {
    if (isDemoMode || !selectedBackendRun) return;
    let active = true;
    apiClient
      .getRunSummary(selectedBackendRun.id)
      .then((res) => {
        if (!active) return;
        setRealSummary(res);
        setRealError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setRealError(
          err instanceof Error ? err.message : "Failed to load topic analytics."
        );
      })
      .finally(() => {
        if (active) setLoadingReal(false);
      });
    return () => {
      active = false;
    };
  }, [isDemoMode, selectedBackendRun]);

  if (!isDemoMode && (!selectedBackendDataset || !selectedBackendRun)) {
    return (
      <div className="space-y-6">
        <h1 className="text-xl font-semibold tracking-tight">Topics</h1>
        <EmptyState
          title="No analysis run selected"
          description="Import a dataset with a topic column and run analysis in Datasets & Imports."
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
        <h1 className="text-xl font-semibold tracking-tight">Topics</h1>
        <EmptyState
          title="No dataset selected"
          description="Load demo data or import a dataset with a topic column."
          action={
            <Button variant="primary" onClick={enterDemoMode}>
              Load demo data
            </Button>
          }
        />
      </div>
    );
  }

  if (!isDemoMode && loadingReal && !realSummary) {
    return <LoadingState label="Loading topic breakdown..." />;
  }

  if (!isDemoMode && realError) {
    return <ErrorState title="Unable to load topics" message={realError} />;
  }

  const topics = isDemoMode
    ? computeTopicBreakdowns(activeMessages).map((t) => ({
        topic: t.topic,
        total: t.total,
        counts: t.counts,
        percentages: t.percentages,
        review_count: t.reviewCount,
      }))
    : realSummary?.topic_breakdown ?? [];

  if (topics.length === 0) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">Topics</h1>
          {isDemoMode ? (
            <StatusBadge tone="warning">Demo data</StatusBadge>
          ) : (
            <StatusBadge tone="success">Real analysis</StatusBadge>
          )}
        </div>
        <EmptyState
          title="No topic metadata in this dataset"
          description="This dataset does not include a mapped topic column. Automatic topic discovery is not implemented, and topic labels are never fabricated."
          action={
            <Link href="/explore">
              <Button variant="secondary">Explore individual messages</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">Topics</h1>
          {isDemoMode ? (
            <StatusBadge tone="warning">Demo data</StatusBadge>
          ) : (
            <StatusBadge tone="success">Real analysis</StatusBadge>
          )}
          <StatusBadge tone="neutral">Provided topic metadata</StatusBadge>
        </div>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Comparing {topics.length} CSV-provided topic categories in{" "}
          {isDemoMode ? selectedDataset?.name : selectedBackendDataset?.name}.
        </p>
      </div>

      <NoticeBanner
        title="Provided topics only"
        description="Categories below come directly from the mapped CSV topic column. Automatic topic discovery or clustering is not used."
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {topics.map((item) => (
          <Card key={item.topic}>
            <CardHeader
              title={item.topic}
              description={`${formatCount(item.total)} messages · ${formatCount(item.review_count)} needing review`}
            />
            <CardContent className="space-y-3">
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                {EMOTION_LABELS.map((emotion) => {
                  const pct = item.percentages[emotion] * 100;
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={emotion}
                      className={EMOTION_META[emotion].barClass}
                      style={{ width: `${pct}%` }}
                      title={`${EMOTION_META[emotion].label}: ${item.counts[emotion]} (${formatPercent(item.percentages[emotion])})`}
                    />
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                {EMOTION_LABELS.map((emotion) => (
                  <div
                    key={emotion}
                    className="flex items-center justify-between rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs"
                  >
                    <EmotionBadge emotion={emotion} showIcon={false} />
                    <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                      {item.counts[emotion]} (
                      {formatPercent(item.percentages[emotion], 0)})
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
