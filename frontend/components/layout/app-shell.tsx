"use client";

import { Menu, Moon, Settings, Sun, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { MessageDetailDrawer } from "@/components/layout/message-detail-drawer";
import { useWorkspace } from "@/components/providers/workspace-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface NavItem {
  href: string;
  label: string;
}

const COMPACT_NAV: NavItem[] = [
  { href: "/", label: "Analyze" },
  { href: "/overview", label: "Overview" },
  { href: "/explore", label: "Explore" },
  { href: "/trends", label: "Trends" },
  { href: "/review", label: "Review" },
  { href: "/model-insights", label: "Research" },
  { href: "/datasets", label: "Datasets" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const {
    isDemoMode,
    exitDemoMode,
    enterDemoMode,
    datasets,
    selectedDatasetId,
    setSelectedDatasetId,
    backendDatasets,
    selectedBackendDatasetId,
    setSelectedBackendDatasetId,
    backendRuns,
    selectedBackendRunId,
    setSelectedBackendRunId,
    activeMessages,
    theme,
    setTheme,
  } = useWorkspace();

  const reviewCount = activeMessages.filter(
    (m) => m.reviewStatus === "needs_review"
  ).length;

  const isLanding = pathname === "/";

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded focus:bg-[var(--accent)] focus:px-3 py-1.5 focus:text-xs focus:font-semibold focus:text-[var(--accent-ink)]"
      >
        Skip to main content
      </a>

      {/* Minimal Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2 text-sm font-semibold tracking-tight text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              <span className="inline-block h-2 w-2 rounded-xs bg-[var(--accent)]" />
              <span>Community Emotion Intelligence</span>
            </Link>

            <nav
              aria-label="Primary navigation"
              className="hidden items-center gap-1 md:flex"
            >
              {COMPACT_NAV.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                      active
                        ? "bg-[var(--bg-surface)] text-[var(--accent-text)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.href === "/review" && isDemoMode && reviewCount > 0 ? (
                      <span className="ml-1.5 font-mono text-[10px] text-[var(--accent)]">
                        {reviewCount}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/settings"
              aria-label="Settings"
              aria-current={pathname.startsWith("/settings") ? "page" : undefined}
              className={`rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                pathname.startsWith("/settings")
                  ? "bg-[var(--bg-surface)] text-[var(--accent-text)]"
                  : ""
              }`}
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} Gruvbox theme`}
              className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="rounded border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] md:hidden"
            >
              {mobileNavOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile navigation */}
        {mobileNavOpen ? (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 md:hidden"
          >
            <div className="flex flex-wrap gap-1.5">
              {COMPACT_NAV.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileNavOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`rounded px-2.5 py-1.5 text-xs font-medium ${
                      active
                        ? "bg-[var(--bg-elevated)] text-[var(--accent-text)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        ) : null}

        {/* Dataset / Run context bar shown on analytics routes (hidden on text-first / landing) */}
        {!isLanding ? (
          <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/70">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="global-dataset-select"
                  className="text-xs font-medium text-[var(--text-muted)]"
                >
                  Dataset:
                </label>
                {isDemoMode ? (
                  datasets.length > 0 ? (
                    <select
                      id="global-dataset-select"
                      value={selectedDatasetId ?? ""}
                      onChange={(e) => setSelectedDatasetId(e.target.value)}
                      className="max-w-[240px] truncate rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]"
                    >
                      {datasets.map((ds) => (
                        <option key={ds.id} value={ds.id}>
                          {ds.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-xs text-[var(--text-muted)]">
                      No demo dataset
                    </span>
                  )
                ) : backendDatasets.length > 0 ? (
                  <>
                    <select
                      id="global-dataset-select"
                      value={selectedBackendDatasetId ?? ""}
                      onChange={(e) =>
                        setSelectedBackendDatasetId(e.target.value || null)
                      }
                      className="max-w-[200px] truncate rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]"
                    >
                      {backendDatasets.map((ds) => (
                        <option key={ds.id} value={ds.id}>
                          {ds.name}
                        </option>
                      ))}
                    </select>
                    {backendRuns.length > 0 ? (
                      <select
                        aria-label="Select analysis run"
                        value={selectedBackendRunId ?? ""}
                        onChange={(e) =>
                          setSelectedBackendRunId(e.target.value || null)
                        }
                        className="max-w-[220px] truncate rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]"
                      >
                        {backendRuns.map((run) => (
                          <option key={run.id} value={run.id}>
                            {run.model_version_name ?? "model"} · {run.status} (
                            {run.processed_count}/{run.total_count})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs text-[var(--text-muted)]">
                        No runs yet
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-xs text-[var(--text-muted)]">
                    No imported datasets
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {isDemoMode ? (
                  <>
                    <StatusBadge tone="warning">Demo data</StatusBadge>
                    <Button size="sm" variant="ghost" onClick={exitDemoMode}>
                      Use real backend
                    </Button>
                  </>
                ) : (
                  <>
                    <StatusBadge tone="success">Real analysis</StatusBadge>
                    <Button size="sm" variant="secondary" onClick={enterDemoMode}>
                      Load demo data
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 focus:outline-none sm:px-6"
      >
        {children}
      </main>

      <MessageDetailDrawer />
    </div>
  );
}
