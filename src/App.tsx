import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Beaker,
  BookOpenCheck,
  CheckCircle2,
  Circle,
  FileText,
  GitFork,
  LayoutDashboard,
  Pause,
  Play,
  Settings,
  SlidersHorizontal,
  TerminalSquare,
  Zap
} from "lucide-react";

import { CENTRAL_CONFIG } from "./config.js";
import { ExecutionMode, ExperimentNode, SwarmRun } from "./types.js";
import { FleetView } from "./components/FleetView.js";
import { FrontierPlot } from "./components/FrontierPlot.js";
import { Playground } from "./components/Playground.js";

type ActiveView = "dashboard" | "playbench" | "results" | "setup";

const NAV_ITEMS: { id: ActiveView; label: string; icon: React.ReactNode }[] = [
  { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={15} /> },
  { id: "playbench", label: "Playbench", icon: <SlidersHorizontal size={15} /> },
  { id: "results", label: "Results", icon: <BookOpenCheck size={15} /> },
  { id: "setup", label: "Setup", icon: <Settings size={15} /> }
];

function displayMode(node?: ExperimentNode | null) {
  if (!node) return "pending";
  if (node.executionMode === "managed_agent" && node.createdOnManagedAgent) return "Managed Agent";
  return "Local fallback";
}

function summarizeChangedFromBaseline(best: ExperimentNode | null, baseline: ExperimentNode | null) {
  if (!best?.metrics || !baseline?.metrics || best.id === baseline.id) return "No comparison yet";
  const lossDelta = baseline.metrics.valLoss - best.metrics.valLoss;
  const scoreDelta = best.metrics.weightedScore - baseline.metrics.weightedScore;
  return `${lossDelta >= 0 ? "-" : "+"}${Math.abs(lossDelta).toFixed(3)} loss, ${scoreDelta >= 0 ? "+" : ""}${scoreDelta.toFixed(1)} score`;
}

function artifactEntries(node: ExperimentNode | null) {
  if (!node) return [];
  return Object.entries(node.artifactManifest || {}).filter(([, value]) => Boolean(value)) as [string, string][];
}

function runStatusLabel(status?: SwarmRun["status"]) {
  if (status === "running") return "Running";
  if (status === "completed") return "Completed";
  if (status === "failed") return "Failed";
  return "Idle";
}

export default function App() {
  const [swarmState, setSwarmState] = useState<SwarmRun | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>("dashboard");
  const [isLaunching, setIsLaunching] = useState(false);
  const [modelCard, setModelCard] = useState("");
  const [isCompilingCard, setIsCompilingCard] = useState(false);

  const [executionMode, setExecutionMode] = useState<ExecutionMode>("managed_agent");
  const [numAgents, setNumAgents] = useState(4);
  const [customObjective, setCustomObjective] = useState(
    "Improve short story continuations so they stay coherent after a simple opening phrase."
  );
  const [datasetId, setDatasetId] = useState("tinystories_reasoning");
  const [paramBudget, setParamBudget] = useState(CENTRAL_CONFIG.constraints.defaultParamBudget);
  const [timeBudget, setTimeBudget] = useState(CENTRAL_CONFIG.constraints.defaultTimeBudget);

  useEffect(() => {
    let cancelled = false;
    let timer: NodeJS.Timeout;

    const pollStatus = async () => {
      try {
        const response = await fetch("/api/swarm/status");
        if (response.ok && !cancelled) {
          const data: SwarmRun = await response.json();
          setSwarmState(data);
          if (!selectedNodeId) {
            const experiments = Object.values(data.experiments);
            const workerNodes = experiments.filter((exp) => exp.parentId !== null);
            const bestWorker = data.bestExperimentId && data.experiments[data.bestExperimentId]?.parentId !== null
              ? data.experiments[data.bestExperimentId]
              : null;
            const firstRunningWorker = workerNodes.find((exp) => exp.status === "running" || exp.status === "evaluating");
            setSelectedNodeId(bestWorker?.id || firstRunningWorker?.id || workerNodes[0]?.id || Object.keys(data.experiments)[0] || null);
          }
        }
      } catch (err) {
        console.error("Failed to poll status", err);
      }
      timer = setTimeout(pollStatus, 1200);
    };

    pollStatus();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectedNodeId]);

  const experimentsList = useMemo(
    () => (swarmState ? Object.values(swarmState.experiments) : []) as ExperimentNode[],
    [swarmState]
  );
  const workerExperiments = experimentsList.filter((exp) => exp.parentId !== null);
  const completedExperiments = experimentsList.filter((exp) => exp.status === "completed");
  const runningExperiments = experimentsList.filter((exp) => exp.status === "running" || exp.status === "evaluating");
  const baselineNode = experimentsList.find((exp) => exp.parentId === null) || null;
  const bestNode = swarmState?.bestExperimentId ? swarmState.experiments[swarmState.bestExperimentId] : null;
  const selectedNode = selectedNodeId && swarmState ? swarmState.experiments[selectedNodeId] : null;
  const allFallback = workerExperiments.length > 0 && workerExperiments.every((exp) => exp.executionMode === "local_fallback" || !exp.createdOnManagedAgent);
  const managedWorkerCount = workerExperiments.filter((exp) => exp.executionMode === "managed_agent" && exp.createdOnManagedAgent).length;
  const executionSummary = managedWorkerCount > 0
    ? `${managedWorkerCount} Managed Agent${managedWorkerCount === 1 ? "" : "s"}`
    : allFallback
      ? "Local fallback"
      : "Pending";

  const startRun = async () => {
    setIsLaunching(true);
    setModelCard("");
    setSelectedNodeId(null);
    try {
      const response = await fetch("/api/swarm/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          objective: customObjective,
          datasetId,
          paramBudget,
          timeBudget,
          mode: executionMode,
          numAgents
        })
      });
      if (!response.ok) throw new Error("Run start failed");
      setActiveView("dashboard");
    } finally {
      setIsLaunching(false);
    }
  };

  const stopRun = async () => {
    await fetch("/api/swarm/stop", { method: "POST" });
  };

  const branchSelected = async () => {
    if (!selectedNodeId) return;
    await fetch("/api/swarm/branch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parentId: selectedNodeId, mode: executionMode })
    });
  };

  const compileModelCard = async () => {
    if (!swarmState?.bestExperimentId) return;
    setIsCompilingCard(true);
    setModelCard("");
    try {
      const response = await fetch("/api/swarm/generate_model_card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ championId: swarmState.bestExperimentId })
      });
      const data = await response.json();
      setModelCard(data.markdown || data.error || "");
    } finally {
      setIsCompilingCard(false);
    }
  };

  const isRunning = swarmState?.status === "running";

  return (
    <div className="min-h-screen bg-surface text-ink">
      <header className="sticky top-0 z-20 border-b border-border bg-surface-raised/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-6 px-6 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
              <Beaker size={16} />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold tracking-tight">TinyLM Swarm Lab</h1>
              <p className="truncate text-xs text-ink-faint">Local research orchestrator</p>
            </div>
          </div>

          <nav className="hidden items-center gap-0.5 rounded-lg bg-surface-sunken p-1 md:flex">
            {NAV_ITEMS.map(({ id, label, icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                className={`nav-tab flex items-center gap-1.5 ${activeView === id ? "nav-tab-active" : ""}`}
              >
                {icon}
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <RunStatusPill status={swarmState?.status} />
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto border-t border-border px-4 py-2 md:hidden">
          {NAV_ITEMS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveView(id)}
              className={`nav-tab whitespace-nowrap ${activeView === id ? "nav-tab-active" : ""}`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-[1400px] px-6 py-8">
        <div className="grid gap-8 xl:grid-cols-[1fr_320px]">
          <div className="min-w-0 space-y-8">
            {activeView === "dashboard" && (
              <>
                <section className="panel p-6">
                  <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="label-xs">Objective</p>
                      <p className="mt-1.5 text-[0.9375rem] font-medium leading-relaxed text-ink">
                        {swarmState?.objective || customObjective}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={startRun}
                        disabled={isLaunching || isRunning}
                        className="btn-primary"
                      >
                        <Play size={15} />
                        {isLaunching ? "Starting…" : "Start run"}
                      </button>
                      <button
                        type="button"
                        onClick={stopRun}
                        disabled={!isRunning}
                        className="btn-secondary"
                      >
                        <Pause size={15} />
                        Stop
                      </button>
                    </div>
                  </div>

                  <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <StatCell
                      label="Workers"
                      value={`${runningExperiments.filter((exp) => exp.parentId !== null).length} / ${workerExperiments.length || numAgents}`}
                    />
                    <StatCell
                      label="Execution"
                      value={executionSummary}
                      tone={managedWorkerCount > 0 ? "success" : allFallback ? "warning" : undefined}
                    />
                    <StatCell label="Best model" value={bestNode?.agentName || "—"} />
                    <StatCell label="vs baseline" value={summarizeChangedFromBaseline(bestNode, baselineNode)} />
                  </div>

                  {allFallback && experimentsList.length > 0 && (
                    <div className="mt-4 rounded-md bg-warning-soft px-4 py-3 text-sm text-ink-muted">
                      This run is using local fallback workers. No Managed Agent execution is active.
                    </div>
                  )}
                </section>

                <section>
                  <SectionHeader
                    icon={<Activity size={18} />}
                    title="Worker fleet"
                    description="Select a worker to inspect details in the sidebar."
                  />
                  <div className="mt-4">
                    <FleetView
                      experiments={workerExperiments}
                      selectedId={selectedNodeId}
                      onSelectExperiment={setSelectedNodeId}
                    />
                  </div>
                </section>

                <section>
                  <SectionHeader
                    icon={<Zap size={18} />}
                    title="Efficiency map"
                    description="Quality vs model size for completed experiments."
                  />
                  <div className="mt-4 panel p-5">
                    {swarmState ? (
                      <FrontierPlot experiments={experimentsList} bestExperimentId={swarmState.bestExperimentId} />
                    ) : (
                      <EmptyState label="Waiting for metrics" />
                    )}
                  </div>
                </section>
              </>
            )}

            {activeView === "playbench" && (
              <section className="space-y-6">
                <SectionHeader
                  icon={<SlidersHorizontal size={18} />}
                  title="Playbench"
                  description="Run a completed checkpoint against a custom prompt."
                />
                <Playground completedExperiments={completedExperiments} initialSelectedId={selectedNodeId} />
              </section>
            )}

            {activeView === "results" && (
              <section className="space-y-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <SectionHeader
                    icon={<BookOpenCheck size={18} />}
                    title="Results"
                    description="Comparison table and compiled model card."
                  />
                  <button
                    type="button"
                    onClick={compileModelCard}
                    disabled={!swarmState?.bestExperimentId || isCompilingCard}
                    className="btn-primary shrink-0"
                  >
                    <FileText size={15} />
                    {isCompilingCard ? "Compiling…" : "Compile model card"}
                  </button>
                </div>

                <ComparisonTable experiments={experimentsList} bestExperimentId={swarmState?.bestExperimentId || null} />

                {modelCard && (
                  <pre className="terminal-block max-h-[480px] whitespace-pre-wrap text-[0.8125rem] leading-relaxed">
                    {modelCard}
                  </pre>
                )}
              </section>
            )}

            {activeView === "setup" && (
              <section className="panel p-6">
                <SectionHeader
                  icon={<Settings size={18} />}
                  title="Run configuration"
                  description="Define the objective, dataset, and execution constraints before starting."
                />

                <div className="mt-8 grid gap-6 lg:grid-cols-2">
                  <label className="lg:col-span-2">
                    <span className="label-xs">Objective</span>
                    <textarea
                      value={customObjective}
                      onChange={(event) => setCustomObjective(event.target.value)}
                      rows={3}
                      className="input-field mt-2 resize-none"
                    />
                  </label>

                  <label>
                    <span className="label-xs">Dataset</span>
                    <select
                      value={datasetId}
                      onChange={(event) => setDatasetId(event.target.value)}
                      className="input-field mt-2"
                    >
                      {CENTRAL_CONFIG.datasets.map((dataset) => (
                        <option key={dataset.id} value={dataset.id}>{dataset.name}</option>
                      ))}
                    </select>
                  </label>

                  <label>
                    <span className="label-xs">Execution mode</span>
                    <select
                      value={executionMode}
                      onChange={(event) => setExecutionMode(event.target.value as ExecutionMode)}
                      className="input-field mt-2"
                    >
                      <option value="managed_agent">Managed Agent if available</option>
                      <option value="local_fallback">Local fallback</option>
                    </select>
                  </label>

                  <label className="lg:col-span-2">
                    <div className="flex items-center justify-between">
                      <span className="label-xs">Agent count</span>
                      <span className="text-sm font-medium text-ink">{numAgents} workers</span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={8}
                      value={numAgents}
                      onChange={(event) => setNumAgents(Number(event.target.value))}
                      className="mt-3 w-full accent-accent"
                    />
                  </label>

                  <label>
                    <span className="label-xs">Size budget</span>
                    <select
                      value={paramBudget}
                      onChange={(event) => setParamBudget(Number(event.target.value))}
                      className="input-field mt-2"
                    >
                      <option value={1000000}>1M params</option>
                      <option value={5000000}>5M params</option>
                      <option value={10000000}>10M params</option>
                    </select>
                  </label>

                  <label>
                    <span className="label-xs">Time budget</span>
                    <select
                      value={timeBudget}
                      onChange={(event) => setTimeBudget(Number(event.target.value))}
                      className="input-field mt-2"
                    >
                      <option value={60}>1 minute</option>
                      <option value={180}>3 minutes</option>
                      <option value={300}>5 minutes</option>
                    </select>
                  </label>
                </div>

                <div className="mt-8 flex justify-end">
                  <button type="button" onClick={startRun} disabled={isLaunching || isRunning} className="btn-primary">
                    <Play size={15} />
                    {isLaunching ? "Starting…" : "Start run"}
                  </button>
                </div>
              </section>
            )}
          </div>

          <aside className="space-y-6">
            <section className="panel p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink">Agent detail</h2>
                {selectedNode && (
                  <span className={`badge ${selectedNode.createdOnManagedAgent ? "badge-success" : "badge-warning"}`}>
                    {displayMode(selectedNode)}
                  </span>
                )}
              </div>
              {selectedNode ? (
                <AgentDetail
                  node={selectedNode}
                  onBranch={branchSelected}
                  canBranch={Boolean(selectedNode.metrics && swarmState?.status !== "running")}
                />
              ) : (
                <EmptyState label="Select a worker" />
              )}
            </section>

            <section className="panel p-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
                <TerminalSquare size={16} className="text-ink-faint" />
                Orchestrator logs
              </h2>
              <div className="max-h-56 space-y-2 overflow-auto">
                {(swarmState?.orchestratorLogs || []).slice(-10).reverse().map((log, index) => (
                  <p key={`${log}-${index}`} className="border-b border-border pb-2 text-xs leading-relaxed text-ink-muted last:border-0">
                    {log.replace(/^\[[^\]]+\]\s*/, "")}
                  </p>
                ))}
                {(!swarmState?.orchestratorLogs || swarmState.orchestratorLogs.length === 0) && (
                  <EmptyState label="No logs yet" />
                )}
              </div>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}

function RunStatusPill({ status }: { status?: SwarmRun["status"] }) {
  const isActive = status === "running";
  return (
    <div className={`badge ${isActive ? "badge-success" : "badge-neutral"}`}>
      <Circle size={6} className={isActive ? "fill-success text-success" : "fill-ink-faint text-ink-faint"} />
      {runStatusLabel(status)}
    </div>
  );
}

function SectionHeader({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div>
      <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
        <span className="text-ink-muted">{icon}</span>
        {title}
      </h2>
      <p className="mt-1 text-sm text-ink-faint">{description}</p>
    </div>
  );
}

function StatCell({ label, value, tone }: { label: string; value: string; tone?: "success" | "warning" }) {
  return (
    <div className="stat-cell">
      <p className="label-xs">{label}</p>
      <p className={`mt-1 truncate text-sm font-semibold ${
        tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : "text-ink"
      }`}>
        {value}
      </p>
    </div>
  );
}

function EmptyState({ label }: { label: string }) {
  return <div className="empty-state">{label}</div>;
}

function AgentDetail({ node, onBranch, canBranch }: { node: ExperimentNode; onBranch: () => void; canBranch: boolean }) {
  const entries = artifactEntries(node);
  return (
    <div className="space-y-5">
      <div>
        <p className="font-medium text-ink">{node.agentName}</p>
        <p className="mt-0.5 text-xs text-ink-faint">{node.role}</p>
      </div>

      <p className="panel-inset p-3 text-sm leading-relaxed text-ink-muted">{node.hypothesis}</p>

      <dl className="grid grid-cols-2 gap-3">
        <DetailTerm label="Status" value={node.status} />
        <DetailTerm label="Sandbox" value={node.managedAgentStatus} />
        <DetailTerm label="Score" value={node.metrics?.weightedScore ?? "—"} />
        <DetailTerm label="Loss" value={node.metrics?.valLoss ?? "—"} />
      </dl>

      {node.managedAgentError && (
        <div className="rounded-md bg-warning-soft px-3 py-2.5 text-xs leading-relaxed text-ink-muted">
          {node.managedAgentError}
        </div>
      )}

      <div>
        <p className="label-xs mb-2">Latest log</p>
        <div className="terminal-block max-h-36">
          {(node.logs || []).slice(-8).map((log, index) => (
            <div key={`${log}-${index}`}>{log}</div>
          ))}
        </div>
      </div>

      {entries.length > 0 && (
        <div>
          <p className="label-xs mb-2">Artifacts</p>
          <div className="space-y-1">
            {entries.map(([key, value]) => (
              <div key={key} className="flex items-center justify-between gap-2 rounded-md bg-surface-sunken px-2.5 py-1.5 text-xs">
                <span className="font-medium text-ink-muted">{key.replace("Path", "")}</span>
                <span className="truncate text-ink-faint" title={value}>{value.split("/").pop()}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <button type="button" onClick={onBranch} disabled={!canBranch} className="btn-secondary w-full justify-center">
        <GitFork size={15} />
        Branch from selected
      </button>
    </div>
  );
}

function DetailTerm({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt className="label-xs">{label}</dt>
      <dd className="mt-1 text-sm font-medium capitalize text-ink">{value}</dd>
    </div>
  );
}

function ComparisonTable({ experiments, bestExperimentId }: { experiments: ExperimentNode[]; bestExperimentId: string | null }) {
  if (experiments.length === 0) {
    return <EmptyState label="No experiments yet" />;
  }

  return (
    <div className="panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-sunken">
              <th className="px-4 py-3 label-xs">Worker</th>
              <th className="px-4 py-3 label-xs">Mode</th>
              <th className="px-4 py-3 label-xs">Status</th>
              <th className="px-4 py-3 label-xs text-right">Loss</th>
              <th className="px-4 py-3 label-xs text-right">Params</th>
              <th className="px-4 py-3 label-xs text-right">Score</th>
            </tr>
          </thead>
          <tbody>
            {experiments.map((exp) => {
              const isBest = exp.id === bestExperimentId;
              return (
                <tr key={exp.id} className={`border-b border-border last:border-0 ${isBest ? "bg-accent-soft/40" : ""}`}>
                  <td className="px-4 py-3 font-medium">
                    {isBest && <CheckCircle2 size={14} className="mr-1.5 inline text-success" />}
                    {exp.agentName}
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{displayMode(exp)}</td>
                  <td className="px-4 py-3 capitalize text-ink-muted">{exp.status}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink-muted">{exp.metrics?.valLoss ?? "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink-muted">{exp.metrics?.paramCount ?? "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-medium">{exp.metrics?.weightedScore ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
