import {
  EMOTION_LABELS,
  type AnalyzedMessage,
  type EmotionCountStat,
  type EmotionLabel,
  type TopicBreakdown,
  type TrendBucket,
} from "@/types/emotion";

export function computeEmotionDistribution(
  messages: AnalyzedMessage[]
): EmotionCountStat[] {
  const total = messages.length;
  const counts: Record<EmotionLabel, number> = {
    anger: 0,
    disgust: 0,
    joy: 0,
    sadness: 0,
  };

  for (const msg of messages) {
    counts[msg.predictedEmotion] += 1;
  }

  return EMOTION_LABELS.map((emotion) => ({
    emotion,
    count: counts[emotion],
    percentage: total > 0 ? counts[emotion] / total : 0,
  }));
}

export function computeDailyTrends(messages: AnalyzedMessage[]): TrendBucket[] {
  const withDates = messages.filter((msg) => {
    if (!msg.timestamp) return false;
    return !Number.isNaN(new Date(msg.timestamp).getTime());
  });

  if (withDates.length === 0) return [];

  const buckets = new Map<string, AnalyzedMessage[]>();
  for (const msg of withDates) {
    const dayKey = new Date(msg.timestamp as string).toISOString().slice(0, 10);
    const list = buckets.get(dayKey) ?? [];
    list.push(msg);
    buckets.set(dayKey, list);
  }

  const sortedDays = Array.from(buckets.keys()).sort();

  return sortedDays.map((day) => {
    const dayMessages = buckets.get(day) ?? [];
    const total = dayMessages.length;
    const counts: Record<EmotionLabel, number> = {
      anger: 0,
      disgust: 0,
      joy: 0,
      sadness: 0,
    };
    for (const msg of dayMessages) {
      counts[msg.predictedEmotion] += 1;
    }
    const percentages: Record<EmotionLabel, number> = {
      anger: total > 0 ? counts.anger / total : 0,
      disgust: total > 0 ? counts.disgust / total : 0,
      joy: total > 0 ? counts.joy / total : 0,
      sadness: total > 0 ? counts.sadness / total : 0,
    };

    const dateObj = new Date(`${day}T00:00:00Z`);
    const bucketLabel = new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(dateObj);

    return {
      bucketLabel,
      bucketStart: `${day}T00:00:00Z`,
      total,
      counts,
      percentages,
    };
  });
}

export function computeTopicBreakdowns(
  messages: AnalyzedMessage[]
): TopicBreakdown[] {
  const withTopics = messages.filter(
    (msg) => msg.topic !== null && msg.topic.trim() !== ""
  );
  if (withTopics.length === 0) return [];

  const groups = new Map<string, AnalyzedMessage[]>();
  for (const msg of withTopics) {
    const topic = (msg.topic as string).trim();
    const list = groups.get(topic) ?? [];
    list.push(msg);
    groups.set(topic, list);
  }

  return Array.from(groups.entries())
    .map(([topic, items]) => {
      const total = items.length;
      const counts: Record<EmotionLabel, number> = {
        anger: 0,
        disgust: 0,
        joy: 0,
        sadness: 0,
      };
      let reviewCount = 0;
      for (const item of items) {
        counts[item.predictedEmotion] += 1;
        if (item.reviewStatus === "needs_review") reviewCount += 1;
      }
      const percentages: Record<EmotionLabel, number> = {
        anger: total > 0 ? counts.anger / total : 0,
        disgust: total > 0 ? counts.disgust / total : 0,
        joy: total > 0 ? counts.joy / total : 0,
        sadness: total > 0 ? counts.sadness / total : 0,
      };
      return { topic, total, counts, percentages, reviewCount };
    })
    .sort((a, b) => b.total - a.total);
}

export function exportMessagesAsCsv(messages: AnalyzedMessage[]): string {
  const headers = [
    "source_row_number",
    "external_id",
    "author_pseudonym",
    "timestamp",
    "source",
    "topic",
    "raw_text",
    "predicted_emotion",
    "confidence",
    "prob_anger",
    "prob_disgust",
    "prob_joy",
    "prob_sadness",
    "review_status",
    "human_corrected_emotion",
    "model_version",
  ];

  const escapeCsv = (value: string | number | null): string => {
    if (value === null || value === undefined) return "";
    const str = String(value);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = messages.map((m) =>
    [
      m.sourceRowNumber,
      m.externalId,
      m.authorPseudonym,
      m.timestamp,
      m.source,
      m.topic,
      m.rawText,
      m.predictedEmotion,
      m.confidence.toFixed(4),
      m.probabilities.anger.toFixed(4),
      m.probabilities.disgust.toFixed(4),
      m.probabilities.joy.toFixed(4),
      m.probabilities.sadness.toFixed(4),
      m.reviewStatus,
      m.humanCorrection?.correctedEmotion ?? "",
      m.modelVersion,
    ]
      .map(escapeCsv)
      .join(",")
  );

  return [headers.join(","), ...rows].join("\n");
}
