import type {
  AnalyzedMessage,
  EmotionLabel,
  ModelMetricsArtifact,
  ReviewReason,
} from "@/types/emotion";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = "API_ERROR") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  let message = `Request failed with status ${response.status}`;
  let code = "API_ERROR";
  try {
    const payload = (await response.json()) as {
      error?: { code?: string; message?: string };
      detail?: string;
      code?: string;
    };
    if (payload.error?.message) message = payload.error.message;
    else if (payload.detail) message = payload.detail;

    if (payload.error?.code) code = payload.error.code;
    else if (payload.code) code = payload.code;
  } catch {
    // Keep default status message when body is not JSON
  }
  return new ApiError(message, response.status, code);
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export interface ColumnMappingPayload {
  text_column: string;
  timestamp_column?: string | null;
  source_column?: string | null;
  topic_column?: string | null;
  external_id_column?: string | null;
  author_pseudonym_column?: string | null;
}

export interface BackendDatasetRecord {
  id: string;
  name: string;
  original_filename: string;
  created_at: string;
  row_count: number;
  status: string;
  metadata_schema: Record<string, unknown>;
}

export interface CsvValidationReport {
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  skipped_rows: number;
  duplicate_text_count: number;
  invalid_timestamp_count: number;
  detected_encoding: string;
  detected_delimiter: string;
  detected_columns: string[];
  selected_mapping: ColumnMappingPayload;
  warnings: string[];
}

export interface PreviewRowRecord {
  source_row_number: number;
  text_original: string;
  timestamp_utc: string | null;
  source: string | null;
  topic: string | null;
  external_message_id: string | null;
  author_pseudonym: string | null;
  warnings: string[];
}

export interface DatasetStageResponse {
  dataset: BackendDatasetRecord;
  detected_encoding: string;
  detected_delimiter: string;
  detected_columns: string[];
  total_rows: number;
  suggested_mapping: ColumnMappingPayload;
  raw_preview_rows: Record<string, string | number>[];
}

export interface DatasetPreviewResponse {
  dataset_id: string;
  validation_report: CsvValidationReport;
  preview_rows: PreviewRowRecord[];
}

export interface DatasetConfirmResponse {
  dataset: BackendDatasetRecord;
  validation_report: CsvValidationReport;
}

export interface MessageSampleRecord {
  id: string;
  source_row_number: number;
  external_message_id: string | null;
  text_original: string;
  timestamp_utc: string | null;
  source: string | null;
  topic: string | null;
  author_pseudonym: string | null;
}

export interface DatasetDetailResponse {
  dataset: BackendDatasetRecord;
  message_count: number;
  has_timestamps: boolean;
  has_topics: boolean;
  has_sources: boolean;
  sample_messages: MessageSampleRecord[];
}

export interface AnalysisRunRecord {
  id: string;
  dataset_id: string;
  model_version_id: string;
  model_version_name: string | null;
  status: string;
  started_at: string;
  completed_at: string | null;
  total_count: number;
  processed_count: number;
  skipped_count: number;
  failed_count: number;
  error_summary: string | null;
}

export interface RunSummaryResponse {
  dataset_id: string;
  dataset_name: string;
  original_filename: string;
  run_id: string;
  run_status: string;
  model_version: string;
  started_at: string;
  completed_at: string | null;
  total_messages_in_run: number;
  processed_count: number;
  skipped_count: number;
  failed_count: number;
  error_summary: string | null;
  total_predictions: number;
  distribution: {
    emotion: EmotionLabel;
    count: number;
    percentage: number;
  }[];
  review_queue_count: number;
  branch_disagreement_count: number;
  branch_disagreement_rate: number | null;
  has_timestamps: boolean;
  missing_timestamp_count: number;
  date_range_start: string | null;
  date_range_end: string | null;
  has_topics: boolean;
  has_sources: boolean;
  available_sources: string[];
  available_topics: string[];
  topic_breakdown: {
    topic: string;
    total: number;
    counts: Record<EmotionLabel, number>;
    percentages: Record<EmotionLabel, number>;
    review_count: number;
  }[];
}

export interface RunTrendsResponse {
  run_id: string;
  granularity: "day" | "week" | "month";
  excluded_missing_timestamps: number;
  total_included: number;
  buckets: {
    bucket_label: string;
    bucket_start: string;
    total: number;
    counts: Record<EmotionLabel, number>;
    percentages: Record<EmotionLabel, number>;
  }[];
}

export interface BranchPredictionRecord {
  predicted_emotion: EmotionLabel;
  probabilities: Record<EmotionLabel, number>;
}

export interface HumanCorrectionRecord {
  id: string;
  prediction_id: string;
  corrected_emotion: EmotionLabel;
  reviewer_id: string | null;
  notes: string | null;
  created_at: string;
}

export interface PredictionItemRecord {
  prediction_id: string;
  message_id: string;
  source_row_number: number;
  text_original: string;
  timestamp_utc: string | null;
  source: string | null;
  topic: string | null;
  predicted_emotion: EmotionLabel;
  probabilities: Record<EmotionLabel, number>;
  lexical_branch: BranchPredictionRecord | null;
  xlmr_branch: BranchPredictionRecord | null;
  top_probability: number;
  top_two_margin: number;
  review_reason: string | null;
  latest_correction: HumanCorrectionRecord | null;
  created_at: string;
}

export interface SinglePredictResponse {
  predicted_emotion: EmotionLabel;
  probabilities: Record<EmotionLabel, number>;
  lexical_branch: BranchPredictionRecord | null;
  xlmr_branch: BranchPredictionRecord | null;
  top_probability: number;
  top_two_margin: number;
  branch_disagreement: boolean;
  review_reason: string | null;
  model_version: string;
  inference_timestamp: string;
}

export interface BackendModelInfoResponse {
  model_name: string;
  model_version: string;
  base_transformer: string;
  ml_ready: boolean;
  class_order: EmotionLabel[];
  fusion_weights: { tfidf: number; xlmr: number };
  max_length: number;
  limitations: string[];
  reported_metrics: {
    validation?: Record<string, { macro_f1: number; accuracy: number }>;
    test?: Record<string, { macro_f1: number; accuracy: number }>;
  } | null;
  paper_reported_metrics: {
    source?: string;
    test?: Record<string, { macro_f1: number; accuracy: number }>;
  } | null;
  provenance: {
    data_rows?: { train: number; validation: number; test: number };
    reproducibility_note?: string;
    test_split_note?: string;
    frozen_module?: string;
  } | null;
}

export interface PaginatedPredictionsResponse {
  run_id: string;
  items: PredictionItemRecord[];
  total: number;
  page: number;
  page_size: number;
}

export function predictionRecordToAnalyzedMessage(
  item: PredictionItemRecord,
  datasetId: string,
  runId: string,
  modelVersion: string
): AnalyzedMessage {
  const reasons: ReviewReason[] = [];
  if (item.review_reason) {
    if (item.review_reason.includes("low_probability")) {
      reasons.push("low_confidence");
    }
    if (item.review_reason.includes("branch_disagreement")) {
      reasons.push("branch_disagreement");
    }
  }

  const branchTop = (b: BranchPredictionRecord | null) =>
    b
      ? {
          predictedEmotion: b.predicted_emotion,
          confidence: b.probabilities[b.predicted_emotion] ?? 0,
          probabilities: b.probabilities,
        }
      : null;

  return {
    id: item.prediction_id,
    datasetId,
    runId,
    sourceRowNumber: item.source_row_number,
    externalId: null,
    authorPseudonym: null,
    rawText: item.text_original,
    timestamp: item.timestamp_utc,
    source: item.source,
    topic: item.topic,
    predictedEmotion: item.predicted_emotion,
    confidence: item.top_probability,
    probabilities: item.probabilities,
    lexicalBranch: branchTop(item.lexical_branch),
    xlmrBranch: branchTop(item.xlmr_branch),
    modelVersion,
    reviewStatus: item.latest_correction
      ? "corrected"
      : item.review_reason
        ? "needs_review"
        : "none",
    reviewReasons: reasons,
    humanCorrection: item.latest_correction
      ? {
          correctedEmotion: item.latest_correction.corrected_emotion,
          note: item.latest_correction.notes ?? "",
          reviewedAt: item.latest_correction.created_at,
          reviewer: item.latest_correction.reviewer_id ?? "reviewer",
        }
      : null,
  };
}

export const apiClient = {
  getBaseUrl(): string {
    return API_BASE_URL;
  },

  async checkHealth(): Promise<{
    status: string;
    version?: string;
    ml?: { ready: boolean; status: string; detail: string };
  }> {
    return requestJson("/health");
  },

  async predictSingle(
    text: string,
    signal?: AbortSignal
  ): Promise<SinglePredictResponse> {
    return requestJson<SinglePredictResponse>("/predict", {
      method: "POST",
      body: JSON.stringify({ text }),
      signal,
    });
  },

  async stageDatasetUpload(
    file: File,
    name?: string
  ): Promise<DatasetStageResponse> {
    const formData = new FormData();
    formData.append("file", file);
    if (name && name.trim() !== "") {
      formData.append("name", name.trim());
    }
    const response = await fetch(`${API_BASE_URL}/datasets`, {
      method: "POST",
      body: formData,
    });
    if (!response.ok) {
      throw await parseErrorResponse(response);
    }
    return (await response.json()) as DatasetStageResponse;
  },

  async previewDataset(
    datasetId: string,
    mapping: ColumnMappingPayload
  ): Promise<DatasetPreviewResponse> {
    return requestJson<DatasetPreviewResponse>(
      `/datasets/${encodeURIComponent(datasetId)}/preview`,
      {
        method: "POST",
        body: JSON.stringify(mapping),
      }
    );
  },

  async confirmDatasetImport(
    datasetId: string,
    payload: ColumnMappingPayload & { name?: string }
  ): Promise<DatasetConfirmResponse> {
    return requestJson<DatasetConfirmResponse>(
      `/datasets/${encodeURIComponent(datasetId)}/confirm`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  async listBackendDatasets(): Promise<BackendDatasetRecord[]> {
    return requestJson<BackendDatasetRecord[]>("/datasets");
  },

  async getDatasetDetail(datasetId: string): Promise<DatasetDetailResponse> {
    return requestJson<DatasetDetailResponse>(
      `/datasets/${encodeURIComponent(datasetId)}`
    );
  },

  async deleteDataset(datasetId: string): Promise<void> {
    return requestJson<void>(`/datasets/${encodeURIComponent(datasetId)}`, {
      method: "DELETE",
    });
  },

  async listDatasetRuns(datasetId: string): Promise<AnalysisRunRecord[]> {
    return requestJson<AnalysisRunRecord[]>(
      `/datasets/${encodeURIComponent(datasetId)}/runs`
    );
  },

  async startAnalysisRun(
    datasetId: string,
    batchSize = 16,
    background = true
  ): Promise<AnalysisRunRecord> {
    return requestJson<AnalysisRunRecord>(
      `/datasets/${encodeURIComponent(datasetId)}/runs`,
      {
        method: "POST",
        body: JSON.stringify({ batch_size: batchSize, background }),
      }
    );
  },

  async getRunStatus(runId: string): Promise<AnalysisRunRecord> {
    return requestJson<AnalysisRunRecord>(
      `/runs/${encodeURIComponent(runId)}`
    );
  },

  async getRunSummary(
    runId: string,
    filters?: {
      emotion?: EmotionLabel | "all";
      source?: string;
      topic?: string;
      dateFrom?: string;
      dateTo?: string;
    }
  ): Promise<RunSummaryResponse> {
    const query = new URLSearchParams();
    if (filters?.emotion && filters.emotion !== "all") {
      query.set("emotion", filters.emotion);
    }
    if (filters?.source && filters.source !== "all") {
      query.set("source", filters.source);
    }
    if (filters?.topic && filters.topic !== "all") {
      query.set("topic", filters.topic);
    }
    if (filters?.dateFrom) {
      query.set("date_from", filters.dateFrom);
    }
    if (filters?.dateTo) {
      query.set("date_to", filters.dateTo);
    }
    const qs = query.toString();
    return requestJson<RunSummaryResponse>(
      `/runs/${encodeURIComponent(runId)}/summary${qs ? `?${qs}` : ""}`
    );
  },

  async getRunTrends(
    runId: string,
    params?: {
      granularity?: "day" | "week" | "month";
      emotion?: EmotionLabel | "all";
      dateFrom?: string;
      dateTo?: string;
    }
  ): Promise<RunTrendsResponse> {
    const query = new URLSearchParams();
    if (params?.granularity) query.set("granularity", params.granularity);
    if (params?.emotion && params.emotion !== "all") {
      query.set("emotion", params.emotion);
    }
    if (params?.dateFrom) query.set("date_from", params.dateFrom);
    if (params?.dateTo) query.set("date_to", params.dateTo);
    const qs = query.toString();
    return requestJson<RunTrendsResponse>(
      `/runs/${encodeURIComponent(runId)}/trends${qs ? `?${qs}` : ""}`
    );
  },

  async listRunPredictions(
    runId: string,
    params?: {
      emotion?: EmotionLabel | "all";
      q?: string;
      source?: string;
      topic?: string;
      dateFrom?: string;
      dateTo?: string;
      reviewStatus?: "needs_review" | "corrected" | "unflagged";
      reviewReason?: string;
      correctedEmotion?: EmotionLabel | "all";
      sortBy?: "row" | "top_probability_asc" | "top_probability_desc" | "review_reason";
      page?: number;
      pageSize?: number;
    }
  ): Promise<PaginatedPredictionsResponse> {
    const query = new URLSearchParams();
    if (params?.emotion && params.emotion !== "all") {
      query.set("emotion", params.emotion);
    }
    if (params?.q) query.set("q", params.q);
    if (params?.source && params.source !== "all") {
      query.set("source", params.source);
    }
    if (params?.topic && params.topic !== "all") {
      query.set("topic", params.topic);
    }
    if (params?.dateFrom) query.set("date_from", params.dateFrom);
    if (params?.dateTo) query.set("date_to", params.dateTo);
    if (params?.reviewStatus) query.set("review_status", params.reviewStatus);
    if (params?.reviewReason && params.reviewReason !== "all") {
      query.set("review_reason", params.reviewReason);
    }
    if (params?.correctedEmotion && params.correctedEmotion !== "all") {
      query.set("corrected_emotion", params.correctedEmotion);
    }
    if (params?.sortBy) query.set("sort_by", params.sortBy);
    if (params?.page) query.set("page", String(params.page));
    if (params?.pageSize) query.set("page_size", String(params.pageSize));
    const qs = query.toString();
    return requestJson<PaginatedPredictionsResponse>(
      `/runs/${encodeURIComponent(runId)}/predictions${qs ? `?${qs}` : ""}`
    );
  },

  getRunExportUrl(
    runId: string,
    params?: {
      emotion?: EmotionLabel | "all";
      q?: string;
      source?: string;
      topic?: string;
      dateFrom?: string;
      dateTo?: string;
      reviewStatus?: "needs_review" | "corrected" | "unflagged";
      reviewReason?: string;
      correctedEmotion?: EmotionLabel | "all";
    }
  ): string {
    const query = new URLSearchParams();
    if (params?.emotion && params.emotion !== "all") {
      query.set("emotion", params.emotion);
    }
    if (params?.q) query.set("q", params.q);
    if (params?.source && params.source !== "all") {
      query.set("source", params.source);
    }
    if (params?.topic && params.topic !== "all") {
      query.set("topic", params.topic);
    }
    if (params?.dateFrom) query.set("date_from", params.dateFrom);
    if (params?.dateTo) query.set("date_to", params.dateTo);
    if (params?.reviewStatus) query.set("review_status", params.reviewStatus);
    if (params?.reviewReason && params.reviewReason !== "all") {
      query.set("review_reason", params.reviewReason);
    }
    if (params?.correctedEmotion && params.correctedEmotion !== "all") {
      query.set("corrected_emotion", params.correctedEmotion);
    }
    const qs = query.toString();
    return `${API_BASE_URL}/runs/${encodeURIComponent(runId)}/export${qs ? `?${qs}` : ""}`;
  },

  async submitCorrection(
    predictionId: string,
    payload: {
      corrected_emotion: EmotionLabel;
      notes?: string;
      reviewer_id?: string;
    }
  ): Promise<HumanCorrectionRecord> {
    return requestJson<HumanCorrectionRecord>(
      `/predictions/${encodeURIComponent(predictionId)}/corrections`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  async getModelInfo(): Promise<BackendModelInfoResponse> {
    return requestJson<BackendModelInfoResponse>("/model/info");
  },

  async getModelInsights(): Promise<ModelMetricsArtifact> {
    return requestJson<ModelMetricsArtifact>("/model/insights");
  },
};
