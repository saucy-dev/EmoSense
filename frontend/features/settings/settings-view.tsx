"use client";

import { Activity, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useWorkspace } from "@/components/providers/workspace-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { apiClient } from "@/lib/api/client";

export function SettingsView() {
  const { isDemoMode, enterDemoMode, exitDemoMode, theme, setTheme } =
    useWorkspace();
  const { showToast } = useToast();
  const [healthStatus, setHealthStatus] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleCheckBackend = async () => {
    setChecking(true);
    setHealthStatus(null);
    try {
      const res = await apiClient.checkHealth();
      setHealthStatus(`Connected (${res.status})`);
      showToast("Backend API health check succeeded.");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to reach backend API";
      setHealthStatus(`Not connected (${message})`);
      showToast("Backend API is not running yet (expected in Milestone 1).", "info");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Appearance, demo mode controls, backend connection, and privacy
          boundaries.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Appearance & Workspace Mode"
            description="Control theme and isolated demo data fixtures"
          />
          <CardContent className="space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium">Color theme</div>
                <div className="text-xs text-[var(--text-secondary)]">
                  Switch between light and dark analytical surfaces.
                </div>
              </div>
              <div className="inline-flex rounded-lg border border-[var(--border-strong)] p-0.5">
                <button
                  type="button"
                  onClick={() => setTheme("light")}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${
                    theme === "light"
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  Light
                </button>
                <button
                  type="button"
                  onClick={() => setTheme("dark")}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${
                    theme === "dark"
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  Dark
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-medium">
                  <span>Demo data mode</span>
                  <StatusBadge tone={isDemoMode ? "warning" : "neutral"}>
                    {isDemoMode ? "Active" : "Off"}
                  </StatusBadge>
                </div>
                <div className="text-xs text-[var(--text-secondary)]">
                  Demo fixtures are kept strictly separate from user datasets.
                </div>
              </div>
              {isDemoMode ? (
                <Button size="sm" variant="secondary" onClick={exitDemoMode}>
                  Exit demo mode
                </Button>
              ) : (
                <Button size="sm" variant="primary" onClick={enterDemoMode}>
                  Load demo data
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader
            title="Backend API Connection"
            description="Environment-configured FastAPI endpoint"
          />
          <CardContent className="space-y-4">
            <div>
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                Configured API Base URL
              </div>
              <code className="mt-1 block rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-xs">
                {apiClient.getBaseUrl()}
              </code>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                size="sm"
                variant="secondary"
                onClick={handleCheckBackend}
                disabled={checking}
              >
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                {checking ? "Checking..." : "Test API health"}
              </Button>
              {healthStatus ? (
                <span className="text-xs text-[var(--text-secondary)]">
                  {healthStatus}
                </span>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Privacy, Safety & Retention Policy"
          description="Operational guardrails for community message analysis"
        />
        <CardContent className="space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
          <div className="flex items-start gap-2">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
            <p>
              Uploaded datasets should use pseudonymous author identifiers
              rather than real names or profile URLs. Raw message content is
              never written to application logs.
            </p>
          </div>
          <p className="pl-6">
            Dataset and analysis-run deletion controls will be connected to
            PostgreSQL cascade deletion in Milestone 2 &amp; Milestone 6.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
