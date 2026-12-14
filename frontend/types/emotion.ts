/**
 * Canonical emotion class order matching metadata.json and xlmr/config.json:
 * ["anger", "disgust", "joy", "sadness"]
 */
export const EMOTION_LABELS = ["anger", "disgust", "joy", "sadness"] as const;

export type EmotionLabel = (typeof EMOTION_LABELS)[number];

export type ProbabilityVector = Record<EmotionLabel, number>;

export type ReviewStatus =
  | "none"
  | "needs_review"
  | "reviewed"
  | "corrected";

export type ReviewReason =
  | "low_confidence"
  | "branch_disagreement"
  | "user_flagged"
  | "missing_metadata";

export interface BranchPrediction {
  predictedEmotion: EmotionLabel;
  confidence: number;
  probabilities: ProbabilityVector;
}

export interface AnalyzedMessage {
  id: string;
  datasetId: string;
  runId: string;
  sourceRowNumber: number;
  externalId: string | null;
  authorPseudonym: string | null;
  /** Original message text preserved verbatim, including emojis and Hinglish spelling. */
  rawText: string;
  timestamp: string | null;
  source: string | null;
  topic: string | null;
  predictedEmotion: EmotionLabel;
  confidence: number;
  probabilities: ProbabilityVector;
  lexicalBranch: BranchPrediction | null;
  xlmrBranch: BranchPrediction | null;
  modelVersion: string;
  reviewStatus: ReviewStatus;
  reviewReasons: ReviewReason[];
  humanCorrection: {
    correctedEmotion: EmotionLabel;
    note: string;
    reviewedAt: string;
    reviewer: string;
  } | null;
}

export interface DatasetSummary {
  id: string;
  name: string;
  fileName: string;
  isDemo: boolean;
  uploadedAt: string;
  rowCount: number;
  validMessageCount: number;
  hasTimestamps: boolean;
  hasTopics: boolean;
  hasSources: boolean;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  latestRunId: string;
  latestRunStatus: "completed" | "processing" | "failed";
  lastAnalyzedAt: string;
  modelVersion: string;
}

export interface AnalysisRun {
  id: string;
  datasetId: string;
  datasetName: string;
  status: "completed" | "processing" | "failed";
  modelVersion: string;
  fusionAlphaLexical: number;
  fusionWeightXlmr: number;
  totalMessages: number;
  usablePredictions: number;
  failedRows: number;
  startedAt: string;
  completedAt: string | null;
}

export interface EmotionCountStat {
  emotion: EmotionLabel;
  count: number;
  percentage: number;
}

export interface TrendBucket {
  bucketLabel: string;
  bucketStart: string;
  total: number;
  counts: Record<EmotionLabel, number>;
  percentages: Record<EmotionLabel, number>;
}

export interface TopicBreakdown {
  topic: string;
  total: number;
  counts: Record<EmotionLabel, number>;
  percentages: Record<EmotionLabel, number>;
  reviewCount: number;
}

export interface ModelMetricsArtifact {
  modelName: string;
  baseTransformer: string;
  modelVersion: string;
  fusionAlphaLexical: number;
  fusionWeightXlmr: number;
  maxLength: number;
  labels: EmotionLabel[];
  dataRows: {
    train: number;
    validation: number;
    test: number;
  };
  validationMetrics: {
    tfidf: { macroF1: number; accuracy: number };
    xlmr: { macroF1: number; accuracy: number };
    fusion: { macroF1: number; accuracy: number };
  };
  testMetrics: {
    tfidf: { macroF1: number; accuracy: number };
    xlmr: { macroF1: number; accuracy: number };
    fusion: { macroF1: number; accuracy: number };
  };
  provenanceNotes: string[];
}
