"use client";

import { ArrowLeft, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ErrorState, LoadingState, NoticeBanner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { apiClient, type DatasetDetailResponse } from "@/lib/api/client";
import { formatCount, formatDateTime } from "@/lib/format";

export function DatasetDetailView({ datasetId }: { datasetId: string }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [detail, setDetail] = useState<DatasetDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getDatasetDetail(datasetId);
      setDetail(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load dataset details."
      );
    } finally {
      setLoading(false);
    }
  }, [datasetId]);

  useEffect(() => {
    let active = true;
    apiClient
      .getDatasetDetail(datasetId)
      .then((res) => {
        if (!active) return;
        setDetail(res);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load dataset details."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [datasetId]);

  const handleDelete = async () => {
    if (!detail) return;
    try {
      await apiClient.deleteDataset(detail.dataset.id);
      showToast(`Deleted dataset "${detail.dataset.name}".`, "info");
      router.push("/datasets");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Unable to delete dataset.",
        "info"
      );
    }
  };

  if (loading) {
    return <LoadingState label="Loading dataset details..." />;
  }

  if (error || !detail) {
    return (
      <div className="space-y-4">
        <Link href="/datasets">
          <Button size="sm" variant="ghost">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Datasets
          </Button>
        </Link>
        <ErrorState
          title="Unable to load dataset"
          message={error ?? "Dataset not found."}
          onRetry={() => void loadDetail()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/datasets"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-text)] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Datasets &amp; Imports
          </Link>
          <div className="mt-2 flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">
              {detail.dataset.name}
            </h1>
            <StatusBadge
              tone={detail.dataset.status === "imported" ? "success" : "warning"}
            >
              {detail.dataset.status}
            </StatusBadge>
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {detail.dataset.original_filename} ·{" "}
            {formatCount(detail.message_count)} persisted messages · Created{" "}
            {formatDateTime(detail.dataset.created_at)}
          </p>
        </div>

        <Button variant="danger" size="sm" onClick={() => void handleDelete()}>
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Delete Dataset
        </Button>
      </div>

      <NoticeBanner
        title="ML analysis pending (Milestone 4)"
        description="Messages are stored verbatim in PostgreSQL. Emotion inference runs will be enabled once the HinEmo ML adapter is integrated in Milestone 4."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent>
            <div className="text-xs text-[var(--text-muted)]">Timestamps</div>
            <div className="mt-1 text-sm font-semibold">
              {detail.has_timestamps ? "Present" : "Not present"}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <div className="text-xs text-[var(--text-muted)]">Topics</div>
            <div className="mt-1 text-sm font-semibold">
              {detail.has_topics ? "Present" : "Not present"}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <div className="text-xs text-[var(--text-muted)]">Sources</div>
            <div className="mt-1 text-sm font-semibold">
              {detail.has_sources ? "Present" : "Not present"}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <CardHeader
          title="Sample Preserved Messages"
          description="First 25 rows ordered by original CSV row number"
        />
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 font-semibold text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">Row #</th>
                <th className="px-4 py-3">Original Text</th>
                <th className="px-4 py-3">Timestamp (UTC)</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Topic</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {detail.sample_messages.map((msg) => (
                <tr key={msg.id}>
                  <td className="px-4 py-2.5 font-mono">{msg.source_row_number}</td>
                  <td className="max-w-lg px-4 py-2.5 text-sm text-[var(--text-primary)]">
                    {msg.text_original}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[var(--text-secondary)]">
                    {msg.timestamp_utc
                      ? formatDateTime(msg.timestamp_utc)
                      : "null"}
                  </td>
                  <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                    {msg.source ?? "—"}
                  </td>
                  <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                    {msg.topic ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
