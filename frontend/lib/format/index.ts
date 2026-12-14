import type { EmotionLabel, ReviewReason } from "@/types/emotion";

export const EMOTION_META: Record<
  EmotionLabel,
  {
    label: string;
    badgeClass: string;
    barClass: string;
    dotClass: string;
    strokeHex: string;
    description: string;
  }
> = {
  anger: {
    label: "Anger",
    badgeClass:
      "bg-[#FB4934]/12 text-[#FB4934] border-[#FB4934]/40",
    barClass: "bg-[#FB4934]",
    dotClass: "bg-[#FB4934]",
    strokeHex: "#FB4934",
    description: "Predicted frustration, hostility, or strong complaint",
  },
  disgust: {
    label: "Disgust",
    badgeClass:
      "bg-[#D3869B]/12 text-[#D3869B] border-[#D3869B]/40",
    barClass: "bg-[#D3869B]",
    dotClass: "bg-[#D3869B]",
    strokeHex: "#D3869B",
    description: "Predicted revulsion, strong disapproval, or aversion",
  },
  joy: {
    label: "Joy",
    badgeClass:
      "bg-[#B8BB26]/12 text-[#B8BB26] border-[#B8BB26]/40",
    barClass: "bg-[#B8BB26]",
    dotClass: "bg-[#B8BB26]",
    strokeHex: "#B8BB26",
    description: "Predicted appreciation, excitement, or positive sentiment",
  },
  sadness: {
    label: "Sadness",
    badgeClass:
      "bg-[#83A598]/12 text-[#83A598] border-[#83A598]/40",
    barClass: "bg-[#83A598]",
    dotClass: "bg-[#83A598]",
    strokeHex: "#83A598",
    description: "Predicted disappointment, grief, or discouragement",
  },
};

export const REVIEW_REASON_LABELS: Record<ReviewReason, string> = {
  low_confidence: "Low top-class probability (< 0.55)",
  branch_disagreement: "TF-IDF and XLM-R branches disagree",
  user_flagged: "Flagged by human reviewer",
  missing_metadata: "Missing or partial message metadata",
};

export function formatPercent(value: number, decimals = 1): string {
  return `${(value * 100).toFixed(decimals)}%`;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return "No timestamp";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Invalid date";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatShortDate(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(date);
}
