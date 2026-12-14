"use client";

import { AlertTriangle, Cpu, GitCompare } from "lucide-react";
import { useEffect, useState } from "react";
import { useWorkspace } from "@/components/providers/workspace-provider";
import { EmotionBadge, StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { NoticeBanner } from "@/components/ui/states";
import {
  apiClient,
  predictionRecordToAnalyzedMessage,
  type BackendModelInfoResponse,
} from "@/lib/api/client";
import { EXPORTED_MODEL_METRICS } from "@/lib/demo/fixtures";
import {
  EMOTION_META,
  formatCount,
  formatDateTime,
  formatPercent,
} from "@/lib/format";
import { EMOTION_LABELS, type AnalyzedMessage } from "@/types/emotion";

export function ModelInsightsView() {
  const { isDemoMode, activeMessages, selectedBackendDataset, selectedBackendRun } =
    useWorkspace();

  const [modelInfo, setModelInfo] = useState<BackendModelInfoResponse | null>(
    null
  );
  const [realMessages, setRealMessages] = useState<AnalyzedMessage[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");

  useEffect(() => {
    let active = true;
    apiClient
      .getModelInfo()
      .then((info) => {
        if (active) setModelInfo(info);
      })
      .catch(() => {
        // Fallback to static exported artifact constants when backend is offline
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (isDemoMode || !selectedBackendRun || !selectedBackendDataset) return;
    let active = true;
    apiClient
      .listRunPredictions(selectedBackendRun.id, { page: 1, pageSize: 50 })
      .then((res) => {
        if (!active) return;
        const mapped = res.items.map((item) =>
          predictionRecordToAnalyzedMessage(
            item,
            selectedBackendDataset.id,
            selectedBackendRun.id,
            selectedBackendRun.model_version_name ?? "hinemo-fusion-v1"
          )
        );
        setRealMessages(mapped);
        if (mapped.length > 0) {
          setSelectedId(mapped[0].id);
        }
      })
      .catch(() => {
        if (active) setRealMessages([]);
      });
    return () => {
      active = false;
    };
  }, [isDemoMode, selectedBackendRun, selectedBackendDataset]);

  const comparableMessages = isDemoMode ? activeMessages : realMessages;
  const inspected =
    comparableMessages.find((m) => m.id === selectedId) ??
    comparableMessages[0] ??
    null;

  const m = EXPORTED_MODEL_METRICS;
  const valMetrics = modelInfo?.reported_metrics?.validation;
  const testMetrics = modelInfo?.reported_metrics?.test;
  const paperTest = modelInfo?.paper_reported_metrics?.test;

  const exportedBranches = [
    {
      name: "Lexical Branch (TF-IDF + Logistic Regression)",
      weight: `${formatPercent(modelInfo?.fusion_weights.tfidf ?? m.fusionAlphaLexical, 0)} weight`,
      val: valMetrics?.["TF-IDF"] ?? {
        macro_f1: m.validationMetrics.tfidf.macroF1,
        accuracy: m.validationMetrics.tfidf.accuracy,
      },
      test: testMetrics?.["TF-IDF"] ?? {
        macro_f1: m.testMetrics.tfidf.macroF1,
        accuracy: m.testMetrics.tfidf.accuracy,
      },
    },
    {
      name: `Contextual Branch (${modelInfo?.base_transformer ?? m.baseTransformer})`,
      weight: `${formatPercent(modelInfo?.fusion_weights.xlmr ?? m.fusionWeightXlmr, 0)} weight`,
      val: valMetrics?.["XLM-R"] ?? {
        macro_f1: m.validationMetrics.xlmr.macroF1,
        accuracy: m.validationMetrics.xlmr.accuracy,
      },
      test: testMetrics?.["XLM-R"] ?? {
        macro_f1: m.testMetrics.xlmr.macroF1,
        accuracy: m.testMetrics.xlmr.accuracy,
      },
    },
    {
      name: "Probability Fusion (0.53 * P_tfidf + 0.47 * P_xlmr)",
      weight: "Fused output",
      val: valMetrics?.["Fusion"] ?? {
        macro_f1: m.validationMetrics.fusion.macroF1,
        accuracy: m.validationMetrics.fusion.accuracy,
      },
      test: testMetrics?.["Fusion"] ?? {
        macro_f1: m.testMetrics.fusion.macroF1,
        accuracy: m.testMetrics.fusion.accuracy,
      },
    },
  ];

  const sortedProbs = inspected
    ? Object.values(inspected.probabilities).sort((a, b) => b - a)
    : [];
  const topTwoMargin =
    sortedProbs.length >= 2 ? sortedProbs[0] - sortedProbs[1] : 0;
  const branchesAgree =
    inspected?.lexicalBranch && inspected?.xlmrBranch
      ? inspected.lexicalBranch.predictedEmotion ===
        inspected.xlmrBranch.predictedEmotion
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">
              Model Insights
            </h1>
            <StatusBadge tone="accent">Research &amp; Diagnostics</StatusBadge>
            {isDemoMode ? (
              <StatusBadge tone="warning">Demo predictions</StatusBadge>
            ) : (
              <StatusBadge tone="success">Real predictions</StatusBadge>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Interactive branch probability comparison, exported{" "}
            <code className="font-mono text-xs">metrics.json</code> scores, and
            research provenance.
          </p>
        </div>
      </div>

      <NoticeBanner
        tone="warning"
        title="Offline research evaluation — not a live accuracy guarantee"
        description="Top-class probability is an uncalibrated model score, not calibrated human confidence. Token-level attribution is not implemented and is never fabricated."
      />

      {/* Interactive Branch Comparison Panel */}
      <Card>
        <CardHeader
          title="Interactive Branch Probability Comparison"
          description="Compare TF-IDF, XLM-R, and Fused (0.53 / 0.47) predictions on an analyzed message"
        />
        <CardContent className="space-y-4">
          {comparableMessages.length === 0 ? (
            <p className="py-4 text-xs text-[var(--text-muted)]">
              No predictions loaded yet. Run an analysis in Datasets &amp; Imports
              or switch to Demo Mode to inspect branch probabilities.
            </p>
          ) : (
            <>
              <div>
                <label
                  htmlFor="model-insights-msg-select"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Select analyzed message
                </label>
                <select
                  id="model-insights-msg-select"
                  value={inspected?.id ?? ""}
                  onChange={(e) => setSelectedId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  {comparableMessages.map((msg) => (
                    <option key={msg.id} value={msg.id}>
                      Row #{msg.sourceRowNumber} · [{EMOTION_META[msg.predictedEmotion].label}{" "}
                      {formatPercent(msg.confidence, 0)}] {msg.rawText.slice(0, 90)}
                    </option>
                  ))}
                </select>
              </div>

              {inspected ? (
                <div className="space-y-4">
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-3.5 text-sm text-[var(--text-primary)]">
                    {inspected.rawText}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1.5">
                      <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                      {branchesAgree === true ? (
                        <StatusBadge tone="success">Branches agree</StatusBadge>
                      ) : branchesAgree === false ? (
                        <StatusBadge tone="warning">Branches disagree</StatusBadge>
                      ) : null}
                    </span>
                    <span className="font-mono">
                      Top prob: {formatPercent(inspected.confidence)}
                    </span>
                    <span className="font-mono">
                      Top-two margin: {formatPercent(topTwoMargin)}
                    </span>
                    <span className="font-mono">
                      Model: {inspected.modelVersion}
                    </span>
                    <span>Time: {formatDateTime(inspected.timestamp)}</span>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {[
                      {
                        title: "TF-IDF Branch (0.53 weight)",
                        branch: inspected.lexicalBranch,
                      },
                      {
                        title: "XLM-R Branch (0.47 weight)",
                        branch: inspected.xlmrBranch,
                      },
                      {
                        title: "Fused Output",
                        branch: {
                          predictedEmotion: inspected.predictedEmotion,
                          confidence: inspected.confidence,
                          probabilities: inspected.probabilities,
                        },
                      },
                    ].map((panel) => (
                      <div
                        key={panel.title}
                        className="space-y-3 rounded-lg border border-[var(--border-subtle)] p-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--text-secondary)]">
                            {panel.title}
                          </span>
                          {panel.branch ? (
                            <EmotionBadge emotion={panel.branch.predictedEmotion} />
                          ) : null}
                        </div>
                        {panel.branch ? (
                          <div className="space-y-2">
                            {EMOTION_LABELS.map((lbl) => {
                              const val = panel.branch!.probabilities[lbl];
                              return (
                                <div key={lbl} className="space-y-1">
                                  <div className="flex justify-between text-[11px]">
                                    <span>{EMOTION_META[lbl].label}</span>
                                    <span className="font-mono tabular-nums">
                                      {formatPercent(val, 1)}
                                    </span>
                                  </div>
                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                                    <div
                                      className={`h-full rounded-full ${EMOTION_META[lbl].barClass}`}
                                      style={{
                                        width: `${Math.round(val * 100)}%`,
                                      }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-xs text-[var(--text-muted)]">
                            Branch output unavailable.
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      {/* Architecture Summary */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardContent>
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <Cpu className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              Model Configuration
            </div>
            <p className="mt-2 text-sm font-semibold">
              {modelInfo?.model_name ?? m.modelName}
            </p>
            <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
              Base: {modelInfo?.base_transformer ?? m.baseTransformer} · max_length=
              {modelInfo?.max_length ?? m.maxLength}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Canonical Class Order
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {(modelInfo?.class_order ?? m.labels).map((label) => (
                <EmotionBadge key={label} emotion={label} />
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Research Corpus Split Sizes
            </div>
            <p className="mt-2 font-mono text-sm font-semibold tabular-nums">
              Train {formatCount(modelInfo?.provenance?.data_rows?.train ?? m.dataRows.train)}{" "}
              · Val{" "}
              {formatCount(
                modelInfo?.provenance?.data_rows?.validation ?? m.dataRows.validation
              )}{" "}
              · Test{" "}
              {formatCount(modelInfo?.provenance?.data_rows?.test ?? m.dataRows.test)}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Labels in the research corpus were GPT-generated.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Exported metrics.json vs Research Paper Reported Metrics */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader
            title="Exported Artifact Metrics (metrics.json)"
            description="Reproduced offline scores for the exported model weights"
          />
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 font-semibold text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Val F1</th>
                  <th className="px-4 py-3">Test F1</th>
                  <th className="px-4 py-3">Test Acc</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {exportedBranches.map((b) => (
                  <tr key={b.name}>
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                      {b.name}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      {b.val.macro_f1.toFixed(4)}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold tabular-nums">
                      {b.test.macro_f1.toFixed(4)}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      {formatPercent(b.test.accuracy, 2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader
            title="Research Paper Reported Metrics (00_START_HERE.md)"
            description="Reported separately from metrics.json; not silently reconciled"
          />
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 font-semibold text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Paper Test F1</th>
                  <th className="px-4 py-3">Paper Test Acc</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {[
                  {
                    label: "TF-IDF",
                    data: paperTest?.["TF-IDF"] ?? {
                      macro_f1: 0.7242,
                      accuracy: 0.7541,
                    },
                  },
                  {
                    label: "XLM-R",
                    data: paperTest?.["XLM-R"] ?? {
                      macro_f1: 0.7778,
                      accuracy: 0.7969,
                    },
                  },
                  {
                    label: "Fusion (0.53 / 0.47)",
                    data: paperTest?.["Fusion"] ?? {
                      macro_f1: 0.7896,
                      accuracy: 0.8096,
                    },
                  },
                ].map((row) => (
                  <tr key={row.label}>
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                      {row.label}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold tabular-nums">
                      {row.data.macro_f1.toFixed(4)}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      {formatPercent(row.data.accuracy, 2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* Limitations & Provenance */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="What the Model Does Not Establish"
            description="Required product and research boundaries"
          />
          <CardContent>
            <ul className="list-disc space-y-2 pl-4 text-xs leading-relaxed text-[var(--text-secondary)]">
              {(modelInfo?.limitations ?? [
                "Predictions are probability estimates, not proof of a person's internal emotional state.",
                "Does not infer intent, diagnose mental health, or determine community policy violations.",
                "Top-class probability is an uncalibrated score, not calibrated confidence.",
                "No external validation has been established across unrelated platforms or communities.",
                "Token-level attribution is not implemented and is never fabricated.",
              ]).map((lim, idx) => (
                <li key={idx}>{lim}</li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader
            title="Dataset &amp; Evaluation Provenance"
            description="Context from metadata.json"
          />
          <CardContent>
            <ul className="space-y-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              {[
                modelInfo?.provenance?.reproducibility_note ?? m.provenanceNotes[3],
                modelInfo?.provenance?.test_split_note ?? m.provenanceNotes[2],
                ...m.provenanceNotes.slice(0, 2),
              ].map((note, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <AlertTriangle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600"
                    aria-hidden="true"
                  />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
