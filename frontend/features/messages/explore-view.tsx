"use client";

import { Download, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useWorkspace } from "@/components/providers/workspace-provider";
import { EmotionBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import {
  apiClient,
  predictionRecordToAnalyzedMessage,
  type PredictionItemRecord,
  type RunSummaryResponse,
} from "@/lib/api/client";
import { exportMessagesAsCsv } from "@/lib/demo/analytics";
import { EMOTION_META, formatDateTime, formatPercent } from "@/lib/format";
import { EMOTION_LABELS, type EmotionLabel } from "@/types/emotion";

const PAGE_SIZE = 10;

export function ExploreView() {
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
  const { showToast } = useToast();

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [emotionFilter, setEmotionFilter] = useState<EmotionLabel | "all">("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [topicFilter, setTopicFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  // Real backend state
  const [realSummary, setRealSummary] = useState<RunSummaryResponse | null>(null);
  const [realItems, setRealItems] = useState<PredictionItemRecord[]>([]);
  const [realTotal, setRealTotal] = useState(0);
  const [loadingReal, setLoadingReal] = useState(false);
  const [realError, setRealError] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (isDemoMode || !selectedBackendRun) return;
    let active = true;
    apiClient
      .getRunSummary(selectedBackendRun.id)
      .then((res) => {
        if (active) setRealSummary(res);
      })
      .catch(() => {
        // Handled by predictions fetch
      });
    return () => {
      active = false;
    };
  }, [isDemoMode, selectedBackendRun]);

  useEffect(() => {
    if (isDemoMode || !selectedBackendRun) return;
    let active = true;
    apiClient
      .listRunPredictions(selectedBackendRun.id, {
        emotion: emotionFilter,
        q: debouncedSearch || undefined,
        source: sourceFilter,
        topic: topicFilter,
        dateFrom: dateFrom ? `${dateFrom}T00:00:00Z` : undefined,
        dateTo: dateTo ? `${dateTo}T23:59:59Z` : undefined,
        page,
        pageSize: PAGE_SIZE,
      })
      .then((res) => {
        if (!active) return;
        setRealItems(res.items);
        setRealTotal(res.total);
        setRealError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setRealError(
          err instanceof Error ? err.message : "Failed to load predictions."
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
    emotionFilter,
    debouncedSearch,
    sourceFilter,
    topicFilter,
    dateFrom,
    dateTo,
    page,
    correctionVersion,
  ]);

  // Demo mode filtering
  const availableSources = useMemo(() => {
    if (!isDemoMode) return realSummary?.available_sources ?? [];
    const set = new Set<string>();
    for (const m of activeMessages) {
      if (m.source) set.add(m.source);
    }
    return Array.from(set).sort();
  }, [isDemoMode, activeMessages, realSummary]);

  const availableTopics = useMemo(() => {
    if (!isDemoMode) return realSummary?.available_topics ?? [];
    const set = new Set<string>();
    for (const m of activeMessages) {
      if (m.topic) set.add(m.topic);
    }
    return Array.from(set).sort();
  }, [isDemoMode, activeMessages, realSummary]);

  const filteredDemoMessages = useMemo(() => {
    if (!isDemoMode) return [];
    const q = debouncedSearch.trim().toLowerCase();
    return activeMessages.filter((m) => {
      if (emotionFilter !== "all" && m.predictedEmotion !== emotionFilter) {
        return false;
      }
      if (sourceFilter !== "all" && m.source !== sourceFilter) return false;
      if (topicFilter !== "all" && m.topic !== topicFilter) return false;
      if (dateFrom && m.timestamp && m.timestamp < `${dateFrom}T00:00:00Z`) {
        return false;
      }
      if (dateTo && m.timestamp && m.timestamp > `${dateTo}T23:59:59Z`) {
        return false;
      }
      if (q) {
        const matchesText = m.rawText.toLowerCase().includes(q);
        const matchesTopic = (m.topic ?? "").toLowerCase().includes(q);
        if (!matchesText && !matchesTopic) return false;
      }
      return true;
    });
  }, [
    isDemoMode,
    activeMessages,
    emotionFilter,
    sourceFilter,
    topicFilter,
    dateFrom,
    dateTo,
    debouncedSearch,
  ]);

  if (!isDemoMode && (!selectedBackendDataset || !selectedBackendRun)) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Explore Messages
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Search, filter, and inspect individual message predictions.
          </p>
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
          <h1 className="text-xl font-semibold tracking-tight">
            Explore Messages
          </h1>
        </div>
        <EmptyState
          title="No messages to explore"
          description="Select a dataset or load demo data."
          action={
            <Button variant="primary" onClick={enterDemoMode}>
              Load demo data
            </Button>
          }
        />
      </div>
    );
  }

  const totalCount = isDemoMode ? filteredDemoMessages.length : realTotal;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const displayedRows = isDemoMode
    ? filteredDemoMessages.slice(
        (safePage - 1) * PAGE_SIZE,
        safePage * PAGE_SIZE
      )
    : realItems.map((item) =>
        predictionRecordToAnalyzedMessage(
          item,
          selectedBackendDataset!.id,
          selectedBackendRun!.id,
          selectedBackendRun!.model_version_name ?? "hinemo-fusion-v1"
        )
      );

  const handleExportCsv = () => {
    if (!isDemoMode && selectedBackendRun) {
      const exportUrl = apiClient.getRunExportUrl(selectedBackendRun.id, {
        emotion: emotionFilter,
        q: debouncedSearch || undefined,
        source: sourceFilter,
        topic: topicFilter,
        dateFrom: dateFrom ? `${dateFrom}T00:00:00Z` : undefined,
        dateTo: dateTo ? `${dateTo}T23:59:59Z` : undefined,
      });
      const link = document.createElement("a");
      link.href = exportUrl;
      link.download = `run_${selectedBackendRun.id}_export.csv`;
      link.click();
      showToast("Downloading filtered UTF-8 CSV export from backend.");
      return;
    }

    const csv = exportMessagesAsCsv(filteredDemoMessages);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${selectedDataset?.id ?? "demo"}-messages.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${filteredDemoMessages.length} demo rows as CSV.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">
              Explore Messages
            </h1>
            {isDemoMode ? (
              <StatusBadge tone="warning">Demo data</StatusBadge>
            ) : (
              <StatusBadge tone="success">Real analysis</StatusBadge>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {totalCount} matching predictions in{" "}
            {isDemoMode ? selectedDataset?.name : selectedBackendDataset?.name}.
            Click any row to inspect branch probabilities.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={handleExportCsv}
          disabled={displayedRows.length === 0}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Export current view CSV
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <label htmlFor="message-search" className="sr-only">
              Search messages
            </label>
            <Search
              className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              id="message-search"
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search Hinglish text..."
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 pr-3 pl-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          <select
            aria-label="Filter by predicted emotion"
            value={emotionFilter}
            onChange={(e) => {
              setEmotionFilter(e.target.value as EmotionLabel | "all");
              setPage(1);
            }}
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
          >
            <option value="all">All emotions</option>
            {EMOTION_LABELS.map((label) => (
              <option key={label} value={label}>
                {EMOTION_META[label].label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by source"
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              setPage(1);
            }}
            disabled={availableSources.length === 0}
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs disabled:opacity-50"
          >
            <option value="all">
              {availableSources.length > 0 ? "All sources" : "No sources"}
            </option>
            {availableSources.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by topic"
            value={topicFilter}
            onChange={(e) => {
              setTopicFilter(e.target.value);
              setPage(1);
            }}
            disabled={availableTopics.length === 0}
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs disabled:opacity-50"
          >
            <option value="all">
              {availableTopics.length > 0 ? "All topics" : "No topics"}
            </option>
            {availableTopics.map((topic) => (
              <option key={topic} value={topic}>
                {topic}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5">
            <input
              type="date"
              aria-label="Date from"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-2 text-xs"
            />
            <input
              type="date"
              aria-label="Date to"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-2 text-xs"
            />
          </div>
        </CardContent>
      </Card>

      {!isDemoMode && realError ? (
        <ErrorState title="Unable to load predictions" message={realError} />
      ) : !isDemoMode && loadingReal ? (
        <LoadingState label="Loading predictions..." />
      ) : displayedRows.length === 0 ? (
        <EmptyState
          title="No matching messages"
          description="Try clearing your search query or filters."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setSearch("");
                setEmotionFilter("all");
                setSourceFilter("all");
                setTopicFilter("all");
                setDateFrom("");
                setDateTo("");
                setPage(1);
              }}
            >
              Reset filters
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 text-xs font-semibold text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Row</th>
                  <th className="px-4 py-3">Message</th>
                  <th className="px-4 py-3">Predicted Emotion</th>
                  <th className="px-4 py-3">Top Prob.</th>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {displayedRows.map((msg) => (
                  <tr
                    key={msg.id}
                    onClick={() => openMessageDetail(msg)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openMessageDetail(msg);
                      }
                    }}
                    tabIndex={0}
                    className="cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]/50 focus-visible:bg-[var(--accent-soft)] focus-visible:outline-none"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-[var(--text-muted)]">
                      #{msg.sourceRowNumber}
                    </td>
                    <td className="max-w-md px-4 py-3">
                      <p className="line-clamp-2 text-sm text-[var(--text-primary)]">
                        {msg.rawText}
                      </p>
                      {msg.topic ? (
                        <span className="mt-1 inline-block text-[11px] text-[var(--text-muted)]">
                          Topic: {msg.topic}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <EmotionBadge emotion={msg.predictedEmotion} />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums whitespace-nowrap text-[var(--text-secondary)]">
                      {formatPercent(msg.confidence)}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap text-[var(--text-secondary)]">
                      {formatDateTime(msg.timestamp)}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap text-[var(--text-secondary)]">
                      {msg.source ?? "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {msg.reviewStatus === "corrected" ? (
                        <StatusBadge tone="success">
                          Corrected (
                          {EMOTION_META[msg.humanCorrection!.correctedEmotion].label})
                        </StatusBadge>
                      ) : msg.reviewStatus === "needs_review" ? (
                        <StatusBadge tone="warning">Needs review</StatusBadge>
                      ) : (
                        <StatusBadge>Unflagged</StatusBadge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)]">
            <span>
              Page {safePage} of {totalPages} ({totalCount} total)
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
