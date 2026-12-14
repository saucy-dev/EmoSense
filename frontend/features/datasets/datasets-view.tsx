"use client";

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Play,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useWorkspace } from "@/components/providers/workspace-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ErrorState, NoticeBanner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import {
  apiClient,
  type AnalysisRunRecord,
  type BackendDatasetRecord,
  type ColumnMappingPayload,
  type DatasetConfirmResponse,
  type DatasetPreviewResponse,
  type DatasetStageResponse,
} from "@/lib/api/client";
import { formatCount, formatDateTime } from "@/lib/format";

export function DatasetsView() {
  const router = useRouter();
  const {
    isDemoMode,
    enterDemoMode,
    exitDemoMode,
    datasets: demoDatasets,
    runs: demoRuns,
    selectedDatasetId,
    setSelectedDatasetId,
    refreshBackendWorkspace,
  } = useWorkspace();
  const { showToast } = useToast();

  // Backend dataset list state
  const [backendDatasets, setBackendDatasets] = useState<BackendDatasetRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<AnalysisRunRecord | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  // Staged import workflow state
  const [datasetNameInput, setDatasetNameInput] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [staged, setStaged] = useState<DatasetStageResponse | null>(null);

  const [mapping, setMapping] = useState<ColumnMappingPayload>({
    text_column: "",
    timestamp_column: null,
    source_column: null,
    topic_column: null,
    external_id_column: null,
    author_pseudonym_column: null,
  });

  const [previewing, setPreviewing] = useState(false);
  const [previewResult, setPreviewResult] =
    useState<DatasetPreviewResponse | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmed, setConfirmed] = useState<DatasetConfirmResponse | null>(null);

  const fetchBackendDatasets = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const items = await apiClient.listBackendDatasets();
      setBackendDatasets(items);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Unable to connect to the FastAPI backend.";
      setListError(msg);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .listBackendDatasets()
      .then((items) => {
        if (!active) return;
        setBackendDatasets(items);
        setListError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg =
          err instanceof Error
            ? err.message
            : "Unable to connect to the FastAPI backend.";
        setListError(msg);
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);
    setStaged(null);
    setPreviewResult(null);
    setConfirmed(null);
    setUploading(true);

    try {
      const res = await apiClient.stageDatasetUpload(file, datasetNameInput);
      setStaged(res);
      setMapping(res.suggested_mapping);
      showToast(
        `Staged ${res.dataset.original_filename} (${formatCount(res.total_rows)} rows).`,
        "info"
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to upload CSV file.";
      setUploadError(msg);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleRunValidationPreview = async () => {
    if (!staged) return;
    setPreviewing(true);
    setUploadError(null);
    try {
      const res = await apiClient.previewDataset(staged.dataset.id, mapping);
      setPreviewResult(res);
      showToast("Validation report updated.");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Validation preview failed.";
      setUploadError(msg);
    } finally {
      setPreviewing(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!staged) return;
    setConfirming(true);
    setUploadError(null);
    try {
      const res = await apiClient.confirmDatasetImport(staged.dataset.id, {
        ...mapping,
        name: datasetNameInput.trim() || staged.dataset.name,
      });
      setConfirmed(res);
      setStaged(null);
      setPreviewResult(null);
      showToast(
        `Imported ${formatCount(res.validation_report.valid_rows)} messages into PostgreSQL.`
      );
      await fetchBackendDatasets();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Dataset import confirmation failed.";
      setUploadError(msg);
    } finally {
      setConfirming(false);
    }
  };

  const handleDeleteDataset = async (datasetId: string, name: string) => {
    try {
      await apiClient.deleteDataset(datasetId);
      showToast(`Deleted dataset "${name}".`, "info");
      await fetchBackendDatasets();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to delete dataset.";
      showToast(msg, "info");
    }
  };

  const handleStartAnalysis = async (datasetId: string) => {
    setRunError(null);
    try {
      const started = await apiClient.startAnalysisRun(datasetId, 16, true);
      setActiveRun(started);
      showToast("Started HinEmo emotion analysis.", "info");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Unable to start analysis run.";
      setRunError(msg);
    }
  };

  useEffect(() => {
    if (!activeRun || activeRun.status !== "running") return;
    let active = true;
    const timer = window.setInterval(() => {
      apiClient
        .getRunStatus(activeRun.id)
        .then(async (updated) => {
          if (!active) return;
          setActiveRun(updated);
          if (updated.status !== "running") {
            window.clearInterval(timer);
            if (updated.status === "completed") {
              showToast(
                `Analysis completed (${updated.processed_count}/${updated.total_count} processed).`
              );
              await refreshBackendWorkspace(updated.dataset_id, updated.id);
              if (isDemoMode) exitDemoMode();
              router.push("/overview");
            }
          }
        })
        .catch(() => {
          // Keep polling on transient network hiccup
        });
    }, 800);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [activeRun, exitDemoMode, isDemoMode, refreshBackendWorkspace, router, showToast]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Datasets &amp; Imports
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Upload CSV files, validate mappings, and persist raw Hinglish
            messages to PostgreSQL.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isDemoMode ? (
            <Button variant="secondary" size="sm" onClick={exitDemoMode}>
              Exit demo mode
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={enterDemoMode}>
              Load demo datasets
            </Button>
          )}
        </div>
      </div>

      {/* Staged Backend CSV Import Workflow */}
      <Card>
        <CardHeader
          title="Import Real CSV Dataset (FastAPI + PostgreSQL)"
          description="Staged workflow: Upload -> Detect & Map Columns -> Preview & Validate -> Confirm Import"
        />
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="dataset-name-input"
                className="block text-xs font-medium text-[var(--text-primary)]"
              >
                Dataset name (optional)
              </label>
              <input
                id="dataset-name-input"
                type="text"
                value={datasetNameInput}
                onChange={(e) => setDatasetNameInput(e.target.value)}
                placeholder="e.g., December Discord Feedback"
                className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              />
            </div>

            <div className="flex items-end">
              <label className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]">
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{uploading ? "Uploading..." : "Select & Upload CSV"}</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  disabled={uploading}
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <p className="text-xs text-[var(--text-muted)]">
            Original Hinglish text, emojis, punctuation, and duplicate messages
            are preserved verbatim. Invalid optional timestamps are recorded as{" "}
            <code className="font-mono">null</code> and reported in warnings.
          </p>

          {uploadError ? (
            <ErrorState title="Import error" message={uploadError} />
          ) : null}

          {/* Step 3-6: Column Mapping & Validation */}
          {staged ? (
            <div className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/30 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium">
                  <FileSpreadsheet className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  <span>
                    Staged: <strong>{staged.dataset.original_filename}</strong> ·{" "}
                    {formatCount(staged.total_rows)} rows · encoding{" "}
                    <code className="font-mono">{staged.detected_encoding}</code>{" "}
                    · delimiter{" "}
                    <code className="font-mono">
                      {staged.detected_delimiter === "\t"
                        ? "\\t"
                        : staged.detected_delimiter}
                    </code>
                  </span>
                </div>
                <StatusBadge tone="accent">Staged (not committed)</StatusBadge>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label
                    htmlFor="map-text-col"
                    className="block text-xs font-medium text-[var(--text-primary)]"
                  >
                    Message text (required)
                  </label>
                  <select
                    id="map-text-col"
                    value={mapping.text_column}
                    onChange={(e) =>
                      setMapping((prev) => ({
                        ...prev,
                        text_column: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  >
                    {staged.detected_columns.map((col) => (
                      <option key={col} value={col}>
                        {col}
                      </option>
                    ))}
                  </select>
                </div>

                {(
                  [
                    ["timestamp_column", "Timestamp (optional)"],
                    ["source_column", "Source / Channel (optional)"],
                    ["topic_column", "Topic / Category (optional)"],
                    ["external_id_column", "External ID (optional)"],
                    ["author_pseudonym_column", "Author Pseudonym (optional)"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <label
                      htmlFor={`map-${key}`}
                      className="block text-xs font-medium text-[var(--text-primary)]"
                    >
                      {label}
                    </label>
                    <select
                      id={`map-${key}`}
                      value={mapping[key] ?? ""}
                      onChange={(e) =>
                        setMapping((prev) => ({
                          ...prev,
                          [key]: e.target.value || null,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    >
                      <option value="">None</option>
                      {staged.detected_columns.map((col) => (
                        <option key={col} value={col}>
                          {col}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleRunValidationPreview}
                  disabled={previewing || !mapping.text_column}
                >
                  {previewing ? "Validating..." : "Validate & Preview Rows"}
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={handleConfirmImport}
                  disabled={confirming || !mapping.text_column}
                >
                  {confirming ? "Importing..." : "Confirm Import to Database"}
                </Button>
              </div>

              {/* Validation Report & Mapped Preview */}
              {previewResult ? (
                <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                    <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                      <div className="text-[var(--text-muted)]">Total rows</div>
                      <div className="mt-0.5 font-mono font-semibold">
                        {formatCount(previewResult.validation_report.total_rows)}
                      </div>
                    </div>
                    <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                      <div className="text-[var(--text-muted)]">Valid rows</div>
                      <div className="mt-0.5 font-mono font-semibold text-emerald-600">
                        {formatCount(previewResult.validation_report.valid_rows)}
                      </div>
                    </div>
                    <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                      <div className="text-[var(--text-muted)]">Skipped/Invalid</div>
                      <div className="mt-0.5 font-mono font-semibold text-amber-600">
                        {formatCount(previewResult.validation_report.skipped_rows)}
                      </div>
                    </div>
                    <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                      <div className="text-[var(--text-muted)]">Invalid timestamps</div>
                      <div className="mt-0.5 font-mono font-semibold">
                        {formatCount(
                          previewResult.validation_report.invalid_timestamp_count
                        )}
                      </div>
                    </div>
                    <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                      <div className="text-[var(--text-muted)]">Duplicates kept</div>
                      <div className="mt-0.5 font-mono font-semibold">
                        {formatCount(
                          previewResult.validation_report.duplicate_text_count
                        )}
                      </div>
                    </div>
                  </div>

                  {previewResult.validation_report.warnings.length > 0 ? (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        Validation warnings
                      </div>
                      <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
                        {previewResult.validation_report.warnings
                          .slice(0, 8)
                          .map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                      </ul>
                    </div>
                  ) : null}

                  <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 font-semibold text-[var(--text-secondary)]">
                        <tr>
                          <th className="px-3 py-2">Row #</th>
                          <th className="px-3 py-2">Preserved Text</th>
                          <th className="px-3 py-2">Timestamp (UTC)</th>
                          <th className="px-3 py-2">Source</th>
                          <th className="px-3 py-2">Topic</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {previewResult.preview_rows.map((r) => (
                          <tr key={r.source_row_number}>
                            <td className="px-3 py-2 font-mono">{r.source_row_number}</td>
                            <td className="max-w-md px-3 py-2">{r.text_original}</td>
                            <td className="px-3 py-2 font-mono">
                              {r.timestamp_utc
                                ? formatDateTime(r.timestamp_utc)
                                : "null"}
                            </td>
                            <td className="px-3 py-2">{r.source ?? "—"}</td>
                            <td className="px-3 py-2">{r.topic ?? "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Step 9-10: Confirmed Import Summary */}
          {confirmed ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-200">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-semibold">
                    Imported &ldquo;{confirmed.dataset.name}&rdquo;
                  </div>
                  <div className="mt-0.5">
                    {formatCount(confirmed.validation_report.valid_rows)} messages
                    saved to PostgreSQL ({confirmed.validation_report.skipped_rows}{" "}
                    skipped).
                  </div>
                </div>
              </div>
              <Link href={`/datasets/${confirmed.dataset.id}`}>
                <Button size="sm" variant="primary">
                  View Dataset Details
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Persisted Backend Datasets */}
      {runError ? (
        <ErrorState title="Analysis run error" message={runError} />
      ) : null}

      {activeRun ? (
        <Card>
          <CardContent className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--text-primary)]">
                Analysis Run ({activeRun.model_version_name ?? "HinEmo"}) ·{" "}
                {activeRun.status}
              </span>
              <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                {formatCount(activeRun.processed_count)} /{" "}
                {formatCount(activeRun.total_count)} processed
                {activeRun.failed_count > 0
                  ? ` (${activeRun.failed_count} failed)`
                  : ""}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all"
                style={{
                  width: `${
                    activeRun.total_count > 0
                      ? Math.round(
                          (activeRun.processed_count / activeRun.total_count) *
                            100
                        )
                      : 0
                  }%`,
                }}
              />
            </div>
            {activeRun.error_summary ? (
              <p className="text-xs text-rose-600">{activeRun.error_summary}</p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        <CardHeader
          title="Imported Datasets (PostgreSQL)"
          description="Real user-imported datasets stored in the backend database"
          action={
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void fetchBackendDatasets()}
              disabled={loadingList}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingList ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </Button>
          }
        />
        {listError ? (
          <CardContent>
            <ErrorState
              title="Backend API unavailable"
              message={`${listError}. Start PostgreSQL and FastAPI to manage real imported datasets.`}
              onRetry={() => void fetchBackendDatasets()}
            />
          </CardContent>
        ) : backendDatasets.length === 0 ? (
          <CardContent>
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">
              No imported datasets in PostgreSQL yet. Upload a CSV above to get
              started.
            </p>
          </CardContent>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 font-semibold text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Dataset</th>
                  <th className="px-4 py-3">Rows</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {backendDatasets.map((ds) => (
                  <tr key={ds.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[var(--text-primary)]">
                        {ds.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {ds.original_filename}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      {formatCount(ds.row_count)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        tone={ds.status === "imported" ? "success" : "warning"}
                      >
                        {ds.status}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">
                      {formatDateTime(ds.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {ds.status === "imported" ? (
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={activeRun?.status === "running"}
                            onClick={() => void handleStartAnalysis(ds.id)}
                          >
                            <Play className="h-3 w-3" aria-hidden="true" />
                            Analyze
                          </Button>
                        ) : null}
                        <Link href={`/datasets/${ds.id}`}>
                          <Button size="sm" variant="secondary">
                            Details
                          </Button>
                        </Link>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleDeleteDataset(ds.id, ds.name)}
                          aria-label={`Delete ${ds.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Clearly Separated Demo Mode Datasets */}
      {isDemoMode ? (
        <Card className="overflow-hidden">
          <CardHeader
            title="Demo Datasets (Isolated Sample Fixtures)"
            description="Used for exploring Overview, Explore Messages, Trends, Topics, and Review Queue"
            action={<StatusBadge tone="warning">Demo data</StatusBadge>}
          />
          <div className="px-5 pt-3">
            <NoticeBanner
              title="Demo mode separation"
              description="Demo datasets are never merged with real PostgreSQL datasets."
            />
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 font-semibold text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Demo Dataset</th>
                  <th className="px-4 py-3">Rows</th>
                  <th className="px-4 py-3">Run Status</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {demoDatasets.map((ds) => {
                  const run = demoRuns.find((r) => r.id === ds.latestRunId);
                  const isActive = ds.id === selectedDatasetId;
                  return (
                    <tr key={ds.id}>
                      <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                        {ds.name}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        {formatCount(ds.validMessageCount)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone="success">
                          {run?.status ?? ds.latestRunStatus}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3">
                        <Button
                          size="sm"
                          variant={isActive ? "primary" : "secondary"}
                          onClick={() => setSelectedDatasetId(ds.id)}
                        >
                          {isActive ? "Active Demo" : "Select Demo"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
