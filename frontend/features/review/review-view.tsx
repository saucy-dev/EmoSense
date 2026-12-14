"use client";

import { CheckCircle2, Eye } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useWorkspace } from "@/components/providers/workspace-provider";
import { EmotionBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
} from "@/lib/api/client";
import {
  EMOTION_META,
  REVIEW_REASON_LABELS,
  formatDateTime,
  formatPercent,
} from "@/lib/format";
import { EMOTION_LABELS, type EmotionLabel, type ReviewReason } from "@/types/emotion";

export function ReviewView() {
  const {
    isDemoMode,
    enterDemoMode,
    selectedDataset,
    activeMessages,
    selectedBackendDataset,
    selectedBackendRun,
    correctionVersion,
    openMessageDetail,
  } = useWorkspace();

  const [statusFilter, setStatusFilter] = useState<
    "needs_review" | "corrected" | "all"
  >("needs_review");
  const [reasonFilter, setReasonFilter] = useState<string>("all");
  const [correctedEmotionFilter, setCorrectedEmotionFilter] = useState<
    EmotionLabel | "all"
  >("all");
  const [sortBy, setSortBy] = useState<
    "top_probability_asc" | "top_probability_desc" | "review_reason" | "row"
  >("top_probability_asc");

  const [realItems, setRealItems] = useState<PredictionItemRecord[]>([]);
  const [loadingReal, setLoadingReal] = useState(false);
  const [realError, setRealError] = useState<string | null>(null);

  useEffect(() => {
    if (isDemoMode || !selectedBackendRun) return;
    let active = true;
    apiClient
      .listRunPredictions(selectedBackendRun.id, {
        reviewStatus: statusFilter === "all" ? undefined : statusFilter,
        reviewReason: reasonFilter === "all" ? undefined : reasonFilter,
        correctedEmotion:
          correctedEmotionFilter === "all" ? undefined : correctedEmotionFilter,
        sortBy,
        page: 1,
        pageSize: 50,
      })
      .then((res) => {
        if (!active) return;
        setRealItems(res.items);
        setRealError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setRealError(
          err instanceof Error ? err.message : "Failed to load review queue."
        );
      })
      .finally(() => {
        if (active) setLoadingReal(false);
      });
    return () => {
      active = false;
    };
  }, [
    isDemoMode,
    selectedBackendRun,
    statusFilter,
    reasonFilter,
    correctedEmotionFilter,
    sortBy,
    correctionVersion,
  ]);

  const demoQueueItems = useMemo(() => {
    if (!isDemoMode) return [];
    const filtered = activeMessages.filter((msg) => {
      if (
        statusFilter === "needs_review" &&
        msg.reviewStatus !== "needs_review"
      ) {
        return false;
      }
      if (statusFilter === "corrected" && msg.reviewStatus !== "corrected") {
        return false;
      }
      if (
        statusFilter === "all" &&
        msg.reviewStatus !== "needs_review" &&
        msg.reviewStatus !== "corrected"
      ) {
        return false;
      }
      if (
        reasonFilter !== "all" &&
        !msg.reviewReasons.includes(reasonFilter as ReviewReason)
      ) {
        return false;
      }
      if (
        correctedEmotionFilter !== "all" &&
        msg.humanCorrection?.correctedEmotion !== correctedEmotionFilter
      ) {
        return false;
      }
      return true;
    });

    if (sortBy === "top_probability_asc") {
      return [...filtered].sort((a, b) => a.confidence - b.confidence);
    }
    if (sortBy === "top_probability_desc") {
      return [...filtered].sort((a, b) => b.confidence - a.confidence);
    }
    return filtered;
  }, [
    isDemoMode,
    activeMessages,
    statusFilter,
    reasonFilter,
    correctedEmotionFilter,
    sortBy,
  ]);

  if (!isDemoMode && (!selectedBackendDataset || !selectedBackendRun)) {
    return (
      <div className="space-y-6">
        <h1 className="text-xl font-semibold tracking-tight">Review Queue</h1>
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
        <h1 className="text-xl font-semibold tracking-tight">Review Queue</h1>
        <EmptyState
          title="No dataset selected"
          description="Load demo data or import a dataset to inspect uncertain predictions."
          action={
            <Button variant="primary" onClick={enterDemoMode}>
              Load demo data
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">
              Review Queue
            </h1>
            {isDemoMode ? (
              <StatusBadge tone="warning">Demo data</StatusBadge>
            ) : (
              <StatusBadge tone="success">Real analysis</StatusBadge>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Suggested for human review because top-class probability is low,
            top-two margin is small, or TF-IDF and XLM-R branches disagree.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by review status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as "needs_review" | "corrected" | "all"
              )
            }
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="needs_review">Needs review</option>
            <option value="corrected">Human reviewed / corrected</option>
            <option value="all">All predictions</option>
          </select>

          <select
            aria-label="Filter by review trigger"
            value={reasonFilter}
            onChange={(e) => setReasonFilter(e.target.value)}
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="all">All triggers</option>
            <option value="low_probability">Low top probability (&lt; 0.55)</option>
            {!isDemoMode ? (
              <option value="small_margin">Small top-two margin (&lt; 0.15)</option>
            ) : null}
            <option value="branch_disagreement">Branch disagreement</option>
          </select>

          <select
            aria-label="Filter by corrected emotion"
            value={correctedEmotionFilter}
            onChange={(e) =>
              setCorrectedEmotionFilter(e.target.value as EmotionLabel | "all")
            }
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="all">All corrected labels</option>
            {EMOTION_LABELS.map((lbl) => (
              <option key={lbl} value={lbl}>
                Corrected: {EMOTION_META[lbl].label}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort review queue"
            value={sortBy}
            onChange={(e) =>
              setSortBy(
                e.target.value as
                  | "top_probability_asc"
                  | "top_probability_desc"
                  | "review_reason"
                  | "row"
              )
            }
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="top_probability_asc">Lowest probability first</option>
            <option value="top_probability_desc">Highest probability first</option>
            <option value="review_reason">By review reason</option>
            <option value="row">Original CSV order</option>
          </select>
        </div>
      </div>

      <NoticeBanner
        title="Decision-support boundary"
        description="A message entering the review queue (or predicted as Anger or Disgust) does not indicate abuse or a policy violation. Human corrections are recorded separately and do not overwrite model outputs."
      />

      {!isDemoMode ? (
        loadingReal && realItems.length === 0 ? (
          <LoadingState label="Loading review queue..." />
        ) : realError ? (
          <ErrorState title="Unable to load review queue" message={realError} />
        ) : realItems.length === 0 ? (
          <EmptyState
            title="No items match this review filter"
            description="Try switching status, review trigger, or corrected emotion filters."
          />
        ) : (
          <div className="space-y-3">
            {realItems.map((item) => (
              <Card key={item.prediction_id} className="p-5">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <EmotionBadge emotion={item.predicted_emotion} />
                      <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                        Top prob: {formatPercent(item.top_probability)} · Margin:{" "}
                        {formatPercent(item.top_two_margin)}
                      </span>
                      {item.latest_correction ? (
                        <StatusBadge tone="success">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Human:{" "}
                          {EMOTION_META[item.latest_correction.corrected_emotion].label}
                        </StatusBadge>
                      ) : (
                        <StatusBadge tone="warning">Needs review</StatusBadge>
                      )}
                    </div>
                    <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                      {item.text_original}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
                      <span>Row #{item.source_row_number}</span>
                      <span>{formatDateTime(item.timestamp_utc)}</span>
                      {item.lexical_branch && item.xlmr_branch ? (
                        <span>
                          TF-IDF:{" "}
                          {EMOTION_META[item.lexical_branch.predicted_emotion].label}{" "}
                          vs. XLM-R:{" "}
                          {EMOTION_META[item.xlmr_branch.predicted_emotion].label}
                        </span>
                      ) : null}
                    </div>
                    {item.review_reason ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {item.review_reason.split(",").map((r) => (
                          <StatusBadge key={r} tone="neutral">
                            {r.replace(/_/g, " ")}
                          </StatusBadge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      openMessageDetail(
                        predictionRecordToAnalyzedMessage(
                          item,
                          selectedBackendDataset!.id,
                          selectedBackendRun!.id,
                          selectedBackendRun!.model_version_name ?? "hinemo-fusion-v1"
                        )
                      )
                    }
                    className="shrink-0"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    Inspect &amp; Correct
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : demoQueueItems.length === 0 ? (
        <EmptyState
          title="No items match this review filter"
          description="Try switching status, review trigger, or corrected emotion filters."
        />
      ) : (
        <div className="space-y-3">
          {demoQueueItems.map((msg) => (
            <Card key={msg.id} className="p-5">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <EmotionBadge emotion={msg.predictedEmotion} />
                    <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                      Top prob: {formatPercent(msg.confidence)}
                    </span>
                    {msg.humanCorrection ? (
                      <StatusBadge tone="success">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Human:{" "}
                        {EMOTION_META[msg.humanCorrection.correctedEmotion].label}
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="warning">Needs review</StatusBadge>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                    {msg.rawText}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {msg.reviewReasons.map((reason) => (
                      <StatusBadge key={reason} tone="neutral">
                        {REVIEW_REASON_LABELS[reason]}
                      </StatusBadge>
                    ))}
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => openMessageDetail(msg)}
                  className="shrink-0"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Inspect &amp; Review
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
