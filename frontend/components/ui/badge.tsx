import type { ReactNode } from "react";
import { EMOTION_META } from "@/lib/format";
import type { EmotionLabel } from "@/types/emotion";

interface EmotionBadgeProps {
  emotion: EmotionLabel;
  showIcon?: boolean;
  size?: "sm" | "md";
}

export function EmotionBadge({
  emotion,
  showIcon = true,
  size = "sm",
}: EmotionBadgeProps) {
  const meta = EMOTION_META[emotion];
  const sizeClass =
    size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-xs font-medium";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border font-medium ${meta.badgeClass} ${sizeClass}`}
      title={meta.description}
    >
      {showIcon ? (
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dotClass}`}
          aria-hidden="true"
        />
      ) : null}
      <span>{meta.label}</span>
    </span>
  );
}

interface StatusBadgeProps {
  children: ReactNode;
  tone?: "neutral" | "accent" | "warning" | "success" | "danger";
}

const TONE_CLASSES: Record<NonNullable<StatusBadgeProps["tone"]>, string> = {
  neutral:
    "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]",
  accent:
    "bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent)]/40",
  warning:
    "bg-[#FABD2F]/12 text-[#FABD2F] border-[#FABD2F]/40",
  success:
    "bg-[#B8BB26]/12 text-[#B8BB26] border-[#B8BB26]/40",
  danger:
    "bg-[#FB4934]/12 text-[#FB4934] border-[#FB4934]/40",
};

export function StatusBadge({ children, tone = "neutral" }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}
