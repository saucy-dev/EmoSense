import { AlertTriangle, Database, Info, Loader2 } from "lucide-react";
import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-12 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-muted)]">
        <Database className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
        {title}
      </h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
        {description}
      </p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function LoadingState({ label = "Loading analysis data..." }: { label?: string }) {
  return (
    <div
      className="flex items-center justify-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-12 text-sm text-[var(--text-secondary)]"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = "Unable to load data",
  message,
  onRetry,
}: ErrorStateProps) {
  return (
    <div
      className="flex flex-col items-start gap-2 rounded-md border border-[#FB4934]/40 bg-[#FB4934]/10 p-4 text-[#FB4934]"
      role="alert"
    >
      <div className="flex items-center gap-2 text-sm font-semibold">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{title}</span>
      </div>
      <p className="text-xs leading-relaxed text-[var(--text-primary)]">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 rounded border border-[#FB4934]/50 bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[#FB4934] hover:bg-[var(--bg-elevated)]"
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function NoticeBanner({
  title,
  description,
  tone = "info",
}: {
  title: string;
  description: string;
  tone?: "info" | "warning";
}) {
  const styles =
    tone === "warning"
      ? "border-[#FABD2F]/40 bg-[#FABD2F]/10 text-[var(--text-secondary)]"
      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]";

  return (
    <div className={`flex items-start gap-2.5 rounded-md border px-4 py-3 text-xs ${styles}`}>
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
      <div>
        <span className="font-semibold text-[var(--text-primary)]">{title}: </span>
        <span>{description}</span>
      </div>
    </div>
  );
}
