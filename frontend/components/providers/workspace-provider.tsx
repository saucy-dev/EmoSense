"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  apiClient,
  type AnalysisRunRecord,
  type BackendDatasetRecord,
} from "@/lib/api/client";
import {
  DEMO_DATASETS,
  DEMO_MESSAGES,
  DEMO_RUNS,
} from "@/lib/demo/fixtures";
import type {
  AnalysisRun,
  AnalyzedMessage,
  DatasetSummary,
  EmotionLabel,
} from "@/types/emotion";

export type ThemeMode = "light" | "dark";

interface WorkspaceContextValue {
  isDemoMode: boolean;
  exitDemoMode: () => void;
  enterDemoMode: () => void;
  // Demo datasets/runs/messages
  datasets: DatasetSummary[];
  runs: AnalysisRun[];
  selectedDatasetId: string | null;
  setSelectedDatasetId: (id: string) => void;
  selectedDataset: DatasetSummary | null;
  selectedRun: AnalysisRun | null;
  activeMessages: AnalyzedMessage[];
  // Real backend datasets/runs
  backendDatasets: BackendDatasetRecord[];
  selectedBackendDatasetId: string | null;
  setSelectedBackendDatasetId: (id: string | null) => void;
  selectedBackendDataset: BackendDatasetRecord | null;
  backendRuns: AnalysisRunRecord[];
  selectedBackendRunId: string | null;
  setSelectedBackendRunId: (id: string | null) => void;
  selectedBackendRun: AnalysisRunRecord | null;
  refreshBackendWorkspace: (
    selectDatasetId?: string,
    selectRunId?: string
  ) => Promise<void>;
  // Shared detail drawer
  selectedMessage: AnalyzedMessage | null;
  openMessageDetail: (message: AnalyzedMessage) => void;
  closeMessageDetail: () => void;
  correctionVersion: number;
  notifyCorrectionSaved: (
    messageId: string,
    correctedEmotion: EmotionLabel,
    note: string,
    reviewedAt: string
  ) => void;
  saveCorrection: (
    messageId: string,
    correctedEmotion: EmotionLabel,
    note: string
  ) => void;
  flagForReview: (messageId: string) => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [isDemoMode, setIsDemoMode] = useState(true);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string | null>(
    DEMO_DATASETS[0].id
  );
  const [demoMessages, setDemoMessages] =
    useState<AnalyzedMessage[]>(DEMO_MESSAGES);

  // Real backend state
  const [backendDatasets, setBackendDatasets] = useState<BackendDatasetRecord[]>(
    []
  );
  const [selectedBackendDatasetId, setSelectedBackendDatasetId] = useState<
    string | null
  >(null);
  const [backendRuns, setBackendRuns] = useState<AnalysisRunRecord[]>([]);
  const [selectedBackendRunId, setSelectedBackendRunId] = useState<
    string | null
  >(null);

  const [selectedMessage, setSelectedMessage] =
    useState<AnalyzedMessage | null>(null);
  const [correctionVersion, setCorrectionVersion] = useState(0);
  const [theme, setTheme] = useState<ThemeMode>("dark");

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "light") {
      root.classList.add("light");
      root.classList.remove("dark");
    } else {
      root.classList.add("dark");
      root.classList.remove("light");
    }
  }, [theme]);

  const refreshBackendWorkspace = useCallback(
    async (selectDatasetId?: string, selectRunId?: string) => {
      try {
        const items = await apiClient.listBackendDatasets();
        const imported = items.filter((d) => d.status === "imported");
        setBackendDatasets(imported);

        const targetDsId =
          selectDatasetId ??
          (imported.some((d) => d.id === selectedBackendDatasetId)
            ? selectedBackendDatasetId
            : imported[0]?.id ?? null);

        setSelectedBackendDatasetId(targetDsId);

        if (targetDsId) {
          const runs = await apiClient.listDatasetRuns(targetDsId);
          setBackendRuns(runs);
          const targetRunId =
            selectRunId ??
            (runs.some((r) => r.id === selectedBackendRunId)
              ? selectedBackendRunId
              : runs[0]?.id ?? null);
          setSelectedBackendRunId(targetRunId);
        } else {
          setBackendRuns([]);
          setSelectedBackendRunId(null);
        }
      } catch {
        // Backend may be offline during demo exploration
      }
    },
    [selectedBackendDatasetId, selectedBackendRunId]
  );

  // Load runs whenever selectedBackendDatasetId changes in real mode
  useEffect(() => {
    if (isDemoMode || !selectedBackendDatasetId) return;
    let active = true;
    apiClient
      .listDatasetRuns(selectedBackendDatasetId)
      .then((runs) => {
        if (!active) return;
        setBackendRuns(runs);
        setSelectedBackendRunId((prev) =>
          prev && runs.some((r) => r.id === prev) ? prev : runs[0]?.id ?? null
        );
      })
      .catch(() => {
        if (!active) return;
        setBackendRuns([]);
        setSelectedBackendRunId(null);
      });
    return () => {
      active = false;
    };
  }, [isDemoMode, selectedBackendDatasetId]);

  const datasets = useMemo(() => (isDemoMode ? DEMO_DATASETS : []), [isDemoMode]);
  const runs = useMemo(() => (isDemoMode ? DEMO_RUNS : []), [isDemoMode]);

  const selectedDataset = useMemo(
    () => datasets.find((d) => d.id === selectedDatasetId) ?? null,
    [datasets, selectedDatasetId]
  );

  const selectedRun = useMemo(
    () =>
      selectedDataset
        ? runs.find((r) => r.id === selectedDataset.latestRunId) ?? null
        : null,
    [runs, selectedDataset]
  );

  const selectedBackendDataset = useMemo(
    () =>
      backendDatasets.find((d) => d.id === selectedBackendDatasetId) ?? null,
    [backendDatasets, selectedBackendDatasetId]
  );

  const selectedBackendRun = useMemo(
    () => backendRuns.find((r) => r.id === selectedBackendRunId) ?? null,
    [backendRuns, selectedBackendRunId]
  );

  const activeMessages = useMemo(() => {
    if (!isDemoMode || !selectedDataset) return [];
    return demoMessages.filter((m) => m.datasetId === selectedDataset.id);
  }, [isDemoMode, selectedDataset, demoMessages]);

  const exitDemoMode = useCallback(() => {
    setIsDemoMode(false);
    setSelectedMessage(null);
    void refreshBackendWorkspace();
  }, [refreshBackendWorkspace]);

  const enterDemoMode = useCallback(() => {
    setIsDemoMode(true);
    setSelectedDatasetId(DEMO_DATASETS[0].id);
    setSelectedMessage(null);
  }, []);

  const openMessageDetail = useCallback((message: AnalyzedMessage) => {
    setSelectedMessage(message);
  }, []);

  const closeMessageDetail = useCallback(() => {
    setSelectedMessage(null);
  }, []);

  const notifyCorrectionSaved = useCallback(
    (
      messageId: string,
      correctedEmotion: EmotionLabel,
      note: string,
      reviewedAt: string
    ) => {
      setCorrectionVersion((v) => v + 1);
      setSelectedMessage((prev) =>
        prev && prev.id === messageId
          ? {
              ...prev,
              reviewStatus: "corrected",
              humanCorrection: {
                correctedEmotion,
                note,
                reviewedAt,
                reviewer: "reviewer",
              },
            }
          : prev
      );
    },
    []
  );

  const saveCorrection = useCallback(
    (messageId: string, correctedEmotion: EmotionLabel, note: string) => {
      setDemoMessages((prev) =>
        prev.map((msg) => {
          if (msg.id !== messageId) return msg;
          return {
            ...msg,
            reviewStatus: "corrected",
            humanCorrection: {
              correctedEmotion,
              note: note.trim(),
              reviewedAt: new Date().toISOString(),
              reviewer: "current_reviewer",
            },
          };
        })
      );
      setSelectedMessage((prev) =>
        prev && prev.id === messageId
          ? {
              ...prev,
              reviewStatus: "corrected",
              humanCorrection: {
                correctedEmotion,
                note: note.trim(),
                reviewedAt: new Date().toISOString(),
                reviewer: "current_reviewer",
              },
            }
          : prev
      );
    },
    []
  );

  const flagForReview = useCallback((messageId: string) => {
    setDemoMessages((prev) =>
      prev.map((msg) => {
        if (msg.id !== messageId) return msg;
        const reasons = msg.reviewReasons.includes("user_flagged")
          ? msg.reviewReasons
          : [...msg.reviewReasons, "user_flagged" as const];
        return {
          ...msg,
          reviewStatus:
            msg.reviewStatus === "corrected" ? "corrected" : "needs_review",
          reviewReasons: reasons,
        };
      })
    );
  }, []);

  const value: WorkspaceContextValue = {
    isDemoMode,
    exitDemoMode,
    enterDemoMode,
    datasets,
    runs,
    selectedDatasetId,
    setSelectedDatasetId,
    selectedDataset,
    selectedRun,
    activeMessages,
    backendDatasets,
    selectedBackendDatasetId,
    setSelectedBackendDatasetId,
    selectedBackendDataset,
    backendRuns,
    selectedBackendRunId,
    setSelectedBackendRunId,
    selectedBackendRun,
    refreshBackendWorkspace,
    selectedMessage,
    openMessageDetail,
    closeMessageDetail,
    correctionVersion,
    notifyCorrectionSaved,
    saveCorrection,
    flagForReview,
    theme,
    setTheme,
  };

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider");
  }
  return ctx;
}
