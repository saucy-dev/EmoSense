"use client";

import { Flag, Save } from "lucide-react";
import { useState } from "react";
import { useWorkspace } from "@/components/providers/workspace-provider";
import { EmotionBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { useToast } from "@/components/ui/toast";
import { apiClient } from "@/lib/api/client";
import {
  EMOTION_META,
  REVIEW_REASON_LABELS,
  formatDateTime,
  formatPercent,
} from "@/lib/format";
import {
  EMOTION_LABELS,
  type AnalyzedMessage,
  type EmotionLabel,
} from "@/types/emotion";

export function MessageDetailDrawer() {
  const { selectedMessage, closeMessageDetail } = useWorkspace();

  if (!selectedMessage) return null;

  return (
    <Drawer
      open={Boolean(selectedMessage)}
      onClose={closeMessageDetail}
      title="Message Inspection"
      subtitle={`Row #${selectedMessage.sourceRowNumber} · ${selectedMessage.modelVersion}`}
    >
      <MessageDetailContent
        key={selectedMessage.id}
        selectedMessage={selectedMessage}
      />
    </Drawer>
  );
}

function MessageDetailContent({
  selectedMessage,
}: {
  selectedMessage: AnalyzedMessage;
}) {
  const { isDemoMode, saveCorrection, notifyCorrectionSaved, flagForReview } =
    useWorkspace();
  const { showToast } = useToast();

  const [correctedEmotion, setCorrectedEmotion] = useState<EmotionLabel>(
    selectedMessage.humanCorrection?.correctedEmotion ??
      selectedMessage.predictedEmotion
  );
  const [note, setNote] = useState(selectedMessage.humanCorrection?.note ?? "");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    if (isDemoMode) {
      saveCorrection(selectedMessage.id, correctedEmotion, note);
      showToast("Human correction recorded in demo mode (model output preserved).");
      return;
    }

    setSaving(true);
    try {
      const saved = await apiClient.submitCorrection(selectedMessage.id, {
        corrected_emotion: correctedEmotion,
        notes: note.trim() || undefined,
      });
      notifyCorrectionSaved(
        selectedMessage.id,
        saved.corrected_emotion,
        saved.notes ?? "",
        saved.created_at
      );
      showToast("Human correction saved to PostgreSQL (model output preserved).");
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Failed to save human correction."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleFlag = () => {
    flagForReview(selectedMessage.id);
    showToast("Message flagged for human review.", "info");
  };

  return (
    <div className="space-y-6">
        {/* Original text preserved verbatim */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Original message (preserved verbatim)
            </span>
            {selectedMessage.source ? (
              <StatusBadge>{selectedMessage.source}</StatusBadge>
            ) : null}
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 text-sm leading-relaxed text-[var(--text-primary)]">
            {selectedMessage.rawText}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
            <span>Time: {formatDateTime(selectedMessage.timestamp)}</span>
            {selectedMessage.topic ? (
              <span>Topic: {selectedMessage.topic}</span>
            ) : null}
            {selectedMessage.authorPseudonym ? (
              <span>Author: {selectedMessage.authorPseudonym}</span>
            ) : null}
          </div>
        </div>

        {/* Fused prediction & probabilities */}
        <div className="space-y-3 rounded-lg border border-[var(--border-subtle)] p-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                Predicted emotion (fused)
              </h3>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                Model probability estimates. These values are not a measure of a
                person&apos;s true emotional state.
              </p>
            </div>
            <EmotionBadge emotion={selectedMessage.predictedEmotion} size="md" />
          </div>

          <div className="space-y-2 pt-1">
            {EMOTION_LABELS.map((label) => {
              const prob = selectedMessage.probabilities[label];
              const meta = EMOTION_META[label];
              return (
                <div key={label} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-[var(--text-primary)]">
                      {meta.label}
                    </span>
                    <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                      {formatPercent(prob, 1)}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className={`h-full rounded-full ${meta.barClass}`}
                      style={{ width: `${Math.round(prob * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Branch comparison */}
        {selectedMessage.lexicalBranch && selectedMessage.xlmrBranch ? (
          <div className="space-y-3 rounded-lg border border-[var(--border-subtle)] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Branch comparison (0.53 TF-IDF + 0.47 XLM-R)
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-3">
                <div className="text-[11px] font-medium text-[var(--text-muted)]">
                  Lexical (TF-IDF + LogReg)
                </div>
                <div className="mt-1.5 flex items-center justify-between">
                  <EmotionBadge
                    emotion={selectedMessage.lexicalBranch.predictedEmotion}
                  />
                  <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                    {formatPercent(selectedMessage.lexicalBranch.confidence)}
                  </span>
                </div>
              </div>
              <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-3">
                <div className="text-[11px] font-medium text-[var(--text-muted)]">
                  Contextual (XLM-R)
                </div>
                <div className="mt-1.5 flex items-center justify-between">
                  <EmotionBadge
                    emotion={selectedMessage.xlmrBranch.predictedEmotion}
                  />
                  <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                    {formatPercent(selectedMessage.xlmrBranch.confidence)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {/* Review reasons */}
        {selectedMessage.reviewReasons.length > 0 ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5 dark:border-amber-800/60 dark:bg-amber-950/25">
            <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
              Review Queue Triggers
            </div>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-amber-800 dark:text-amber-300">
              {selectedMessage.reviewReasons.map((reason) => (
                <li key={reason}>{REVIEW_REASON_LABELS[reason]}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Human correction form (never overwrites original prediction) */}
        <form
          onSubmit={handleSave}
          className="space-y-3 rounded-lg border border-[var(--border-subtle)] p-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Human Review &amp; Correction
            </h3>
            {selectedMessage.humanCorrection ? (
              <StatusBadge tone="success">Corrected</StatusBadge>
            ) : null}
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Saving a human label records your review separately and never
            overwrites the original model prediction. Corrections are not
            automatically treated as ground truth without adjudication.
          </p>

          {selectedMessage.humanCorrection ? (
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs dark:border-emerald-800/60 dark:bg-emerald-950/30">
              <span className="text-[var(--text-secondary)]">
                Model: <strong>{EMOTION_META[selectedMessage.predictedEmotion].label}</strong>
              </span>
              <span className="text-[var(--text-muted)]">→</span>
              <span className="text-emerald-800 dark:text-emerald-300">
                Human: <strong>{EMOTION_META[selectedMessage.humanCorrection.correctedEmotion].label}</strong>
              </span>
            </div>
          ) : null}

          {saveError ? (
            <div
              role="alert"
              className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"
            >
              {saveError}
            </div>
          ) : null}

          <div>
            <label
              htmlFor="correction-emotion"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Reviewer label
            </label>
            <select
              id="correction-emotion"
              value={correctedEmotion}
              onChange={(e) =>
                setCorrectedEmotion(e.target.value as EmotionLabel)
              }
              className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              {EMOTION_LABELS.map((label) => (
                <option key={label} value={label}>
                  {EMOTION_META[label].label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="correction-note"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Review note (optional)
            </label>
            <textarea
              id="correction-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., Sarcastic Hinglish phrasing; context indicates frustration rather than joy."
              className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {isDemoMode ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleFlag}
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                Flag for review
              </Button>
            ) : (
              <span className="text-[11px] text-[var(--text-muted)]">
                Persisted to HumanCorrection table
              </span>
            )}
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={saving}
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? "Saving..." : "Save correction"}
            </Button>
          </div>
        </form>
      </div>
  );
}
