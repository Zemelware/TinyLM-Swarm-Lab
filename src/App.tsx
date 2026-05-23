import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  Beaker,
  BookOpenCheck,
  CheckCircle2,
  FileText,
  GitFork,
  Pause,
  Play,
  Settings,
  SlidersHorizontal,
  TerminalSquare
} from "lucide-react";

import { CENTRAL_CONFIG } from "./config.js";
import { ExecutionMode, ExperimentNode, SwarmRun } from "./types.js";
import { ExperimentTree } from "./components/ExperimentTree.js";
import { FleetView } from "./components/FleetView.js";
import { FrontierPlot } from "./components/FrontierPlot.js";
import { Playground } from "./components/Playground.js";

type ActiveView = "dashboard" | "playbench" | "results" | "setup";

function displayMode(node?: ExperimentNode | null) {
  if (!node) return "pending";
  if (node.executionMode === "managed_agent" && node.createdOnManagedAgent) return "Managed Agent";
  return "Local fallback";
}

function summarizeChangedFromBaseline(best: ExperimentNode | null, baseline: ExperimentNode | null) {
  if (!best?.metrics || !baseline?.metrics || best.id === baseline.id) return "No completed comparison yet";
  const lossDelta = baseline.metrics.valLoss - best.metrics.valLoss;
  const scoreDelta = best.metrics.weightedScore - baseline.metrics.weightedScore;
  return `${lossDelta >= 0 ? "-" : "+"}${Math.abs(lossDelta).toFixed(3)} loss, ${scoreDelta >= 0 ? "+" : ""}${scoreDelta.toFixed(1)} score`;
}

function artifactEntries(node: ExperimentNode | null) {
  if (!node) return [];
  return Object.entries(node.artifactManifest || {}).filter(([, value]) => Boolean(value)) as [string, string][];
}

export default function App() {
  const [swarmState, setSwarmState] = useState<SwarmRun | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>("dashboard");
  const [isLaunching, setIsLaunching] = useState(false);
  const [modelCard, setModelCard] = useState("");
  const [isCompilingCard, setIsCompilingCard] = useState(false);

  const [executionMode, setExecutionMode] = useState<ExecutionMode>("local_fallback");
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
      : "pending";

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

  return (
    <div className="min-h-screen bg-[#f4f1ea] text-neutral-950">
      <header className="border-b border-neutral-900 bg-[#191917] text-stone-100">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-5 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-lime-300">
              <Beaker size={15} />
              Local research orchestrator
            </div>
            <h1 className="font-serif text-4xl tracking-tight md:text-5xl">TinyLM Swarm Lab</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-stone-300">
              A mission-control UI for tiny language-model experiments. Gemini proposes hypotheses; workers execute code and return artifacts.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {(["dashboard", "playbench", "results", "setup"] as ActiveView[]).map((view) => (
              <button
                key={view}
                onClick={() => setActiveView(view)}
                className={`rounded-sm border px-4 py-2 text-sm font-semibold capitalize ${
                  activeView === view
                    ? "border-lime-300 bg-lime-300 text-neutral-950"
                    : "border-stone-600 text-stone-300 hover:border-stone-200"
                }`}
              >
                {view === "playbench" ? "Playbench" : view}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-5 px-5 py-6 xl:grid-cols-[1fr_360px]">
        <section className="space-y-5">
          {activeView === "dashboard" && (
            <>
              <section className="rounded-md border border-neutral-900 bg-white p-5 shadow-sm">
                <div className="grid gap-4 lg:grid-cols-[1.4fr_repeat(4,1fr)]">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">Objective</div>
                    <div className="mt-2 text-lg font-semibold leading-6">{swarmState?.objective || customObjective}</div>
                  </div>
                  <Metric label="Workers running" value={`${runningExperiments.filter((exp) => exp.parentId !== null).length}/${workerExperiments.length || numAgents}`} />
                  <Metric label="Execution" value={executionSummary} tone={managedWorkerCount > 0 ? "green" : allFallback ? "amber" : undefined} />
                  <Metric label="Current best model" value={bestNode?.agentName || "pending"} />
                  <Metric label="Changed from baseline" value={summarizeChangedFromBaseline(bestNode, baselineNode)} />
                </div>

                <div className="mt-5 flex flex-wrap gap-2 border-t border-stone-200 pt-4">
                  <button
                    onClick={startRun}
                    disabled={isLaunching || swarmState?.status === "running"}
                    className="flex items-center gap-2 rounded-sm bg-neutral-950 px-4 py-2 text-sm font-semibold text-white disabled:bg-stone-300"
                  >
                    <Play size={16} />
                    {isLaunching ? "Starting" : "Start run"}
                  </button>
                  <button
                    onClick={stopRun}
                    disabled={swarmState?.status !== "running"}
                    className="flex items-center gap-2 rounded-sm border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-900 disabled:text-stone-400"
                  >
                    <Pause size={16} />
                    Stop scheduling
                  </button>
                  {allFallback && experimentsList.length > 0 && (
                    <div className="rounded-sm border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                      This run is using Local fallback workers. No UI state is claiming Managed Agent execution.
                    </div>
                  )}
                </div>
              </section>

              <section className="grid gap-5 2xl:grid-cols-[1.15fr_0.85fr]">
                <div className="rounded-md border border-stone-300 bg-[#fbfaf6] p-4">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="flex items-center gap-2 text-xl font-semibold">
                        <Activity size={20} />
                        Active Worker Fleet
                      </h2>
                      <p className="mt-1 text-sm text-stone-600">One card per active worker. Baseline stays in the tree and results table.</p>
                    </div>
                  </div>
                  <FleetView experiments={workerExperiments} selectedId={selectedNodeId} onSelectExperiment={setSelectedNodeId} />
                </div>

                <div className="space-y-5">
                  <section className="rounded-md border border-stone-300 bg-white p-4">
                    <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
                      <GitFork size={18} />
                      Experiment Tree
                    </h2>
                    {swarmState ? (
                      <ExperimentTree
                        experiments={swarmState.experiments}
                        selectedId={selectedNodeId}
                        onSelectNode={setSelectedNodeId}
                        bestExperimentId={swarmState.bestExperimentId}
                      />
                    ) : (
                      <Empty label="No run yet" />
                    )}
                  </section>

                  <section className="rounded-md border border-stone-300 bg-white p-4">
                    <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
                      <ArrowDownRight size={18} />
                      Pareto Frontier
                    </h2>
                    {swarmState ? <FrontierPlot experiments={experimentsList} bestExperimentId={swarmState.bestExperimentId} /> : <Empty label="Waiting for metrics" />}
                  </section>
                </div>
              </section>
            </>
          )}

          {activeView === "playbench" && (
            <section className="space-y-5">
              <div className="rounded-md border border-neutral-900 bg-white p-5">
                <h2 className="flex items-center gap-2 text-2xl font-semibold">
                  <SlidersHorizontal size={22} />
                  Playbench
                </h2>
                <p className="mt-1 text-sm text-stone-600">Run a completed checkpoint against a prompt.</p>
              </div>
              <Playground completedExperiments={completedExperiments} initialSelectedId={selectedNodeId} />
            </section>
          )}

          {activeView === "results" && (
            <section className="space-y-5">
              <div className="rounded-md border border-neutral-900 bg-white p-5">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div>
                    <h2 className="flex items-center gap-2 text-2xl font-semibold">
                      <BookOpenCheck size={22} />
                      Results
                    </h2>
                    <p className="mt-1 text-sm text-stone-600">Winning lineage, comparison table, and final model card.</p>
                  </div>
                  <button
                    onClick={compileModelCard}
                    disabled={!swarmState?.bestExperimentId || isCompilingCard}
                    className="flex items-center gap-2 rounded-sm bg-neutral-950 px-4 py-2 text-sm font-semibold text-white disabled:bg-stone-300"
                  >
                    <FileText size={16} />
                    {isCompilingCard ? "Compiling" : "Compile model card"}
                  </button>
                </div>
              </div>

              <ComparisonTable experiments={experimentsList} bestExperimentId={swarmState?.bestExperimentId || null} />
              {modelCard && (
                <pre className="max-h-[520px] overflow-auto rounded-md border border-neutral-900 bg-[#191917] p-5 text-sm leading-6 text-stone-100">
                  {modelCard}
                </pre>
              )}
            </section>
          )}

          {activeView === "setup" && (
            <section className="rounded-md border border-neutral-900 bg-white p-5">
              <h2 className="mb-5 flex items-center gap-2 text-2xl font-semibold">
                <Settings size={22} />
                Setup
              </h2>

              <div className="grid gap-5 lg:grid-cols-2">
                <label className="lg:col-span-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Objective</span>
                  <textarea
                    value={customObjective}
                    onChange={(event) => setCustomObjective(event.target.value)}
                    rows={4}
                    className="mt-2 w-full rounded-sm border border-stone-300 bg-stone-50 p-3 text-sm outline-none focus:border-neutral-950"
                  />
                </label>

                <label>
                  <span className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Dataset</span>
                  <select
                    value={datasetId}
                    onChange={(event) => setDatasetId(event.target.value)}
                    className="mt-2 w-full rounded-sm border border-stone-300 bg-stone-50 p-3 text-sm outline-none focus:border-neutral-950"
                  >
                    {CENTRAL_CONFIG.datasets.map((dataset) => (
                      <option key={dataset.id} value={dataset.id}>{dataset.name}</option>
                    ))}
                  </select>
                </label>

                <label>
                  <span className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Execution mode</span>
                  <select
                    value={executionMode}
                    onChange={(event) => setExecutionMode(event.target.value as ExecutionMode)}
                    className="mt-2 w-full rounded-sm border border-stone-300 bg-stone-50 p-3 text-sm outline-none focus:border-neutral-950"
                  >
                    <option value="local_fallback">Local fallback</option>
                    <option value="managed_agent">Managed Agent if available</option>
                  </select>
                </label>

                <label>
                  <span className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Agent count</span>
                  <input
                    type="range"
                    min={2}
                    max={8}
                    value={numAgents}
                    onChange={(event) => setNumAgents(Number(event.target.value))}
                    className="mt-4 w-full accent-neutral-950"
                  />
                  <div className="mt-2 text-sm font-semibold">{numAgents} hypothesis workers</div>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label>
                    <span className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Size budget</span>
                    <select value={paramBudget} onChange={(event) => setParamBudget(Number(event.target.value))} className="mt-2 w-full rounded-sm border border-stone-300 bg-stone-50 p-3 text-sm">
                      <option value={1000000}>1M params</option>
                      <option value={5000000}>5M params</option>
                      <option value={10000000}>10M params</option>
                    </select>
                  </label>
                  <label>
                    <span className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Time budget</span>
                    <select value={timeBudget} onChange={(event) => setTimeBudget(Number(event.target.value))} className="mt-2 w-full rounded-sm border border-stone-300 bg-stone-50 p-3 text-sm">
                      <option value={60}>1 minute</option>
                      <option value={180}>3 minutes</option>
                      <option value={300}>5 minutes</option>
                    </select>
                  </label>
                </div>
              </div>
            </section>
          )}
        </section>

        <aside className="space-y-5">
          <section className="rounded-md border border-neutral-900 bg-white p-4 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <SlidersHorizontal size={18} />
                Agent Detail
              </h2>
              {selectedNode && (
                <span className="rounded-sm border border-stone-300 bg-stone-50 px-2 py-1 text-xs font-semibold">
                  {displayMode(selectedNode)}
                </span>
              )}
            </div>
            {selectedNode ? (
              <AgentDetail node={selectedNode} onBranch={branchSelected} canBranch={Boolean(selectedNode.metrics && swarmState?.status !== "running")} />
            ) : (
              <Empty label="Select a worker" />
            )}
          </section>

          <section className="rounded-md border border-stone-300 bg-white p-4">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <TerminalSquare size={18} />
              Latest Orchestrator Logs
            </h2>
            <div className="max-h-72 space-y-2 overflow-auto text-xs leading-5 text-stone-600">
              {(swarmState?.orchestratorLogs || []).slice(-12).reverse().map((log, index) => (
                <div key={`${log}-${index}`} className="border-b border-stone-100 pb-2">{log.replace(/^\[[^\]]+\]\s*/, "")}</div>
              ))}
              {(!swarmState?.orchestratorLogs || swarmState.orchestratorLogs.length === 0) && <Empty label="No logs yet" />}
            </div>
          </section>
        </aside>
      </main>
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: "amber" | "green" }) {
  return (
    <div className="border-l border-stone-200 pl-4">
      <div className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">{label}</div>
      <div className={`mt-2 line-clamp-2 text-base font-semibold ${tone === "amber" ? "text-amber-800" : tone === "green" ? "text-emerald-800" : "text-neutral-950"}`}>
        {value}
      </div>
    </div>
  );
}

function Empty({ label }: { label: string }) {
  return <div className="rounded-sm border border-dashed border-stone-300 bg-stone-50 p-6 text-center text-sm text-stone-500">{label}</div>;
}

function AgentDetail({ node, onBranch, canBranch }: { node: ExperimentNode; onBranch: () => void; canBranch: boolean }) {
  const entries = artifactEntries(node);
  return (
    <div className="space-y-4">
      <div>
        <div className="text-sm font-semibold">{node.agentName}</div>
        <div className="mt-1 text-xs text-stone-500">{node.role}</div>
      </div>

      <div className="rounded-sm bg-stone-50 p-3 text-sm leading-5 text-neutral-800">{node.hypothesis}</div>

      <dl className="grid grid-cols-2 gap-3 text-sm">
        <DetailTerm label="Status" value={node.status} />
        <DetailTerm label="Sandbox" value={node.managedAgentStatus} />
        <DetailTerm label="Score" value={node.metrics?.weightedScore ?? "pending"} />
        <DetailTerm label="Loss" value={node.metrics?.valLoss ?? "pending"} />
      </dl>

      {node.managedAgentError && (
        <div className="rounded-sm border border-amber-300 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
          {node.managedAgentError}
        </div>
      )}

      <div>
        <div className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Latest log</div>
        <div className="max-h-40 overflow-auto rounded-sm bg-neutral-950 p-3 font-mono text-xs leading-5 text-lime-200">
          {(node.logs || []).slice(-10).map((log, index) => <div key={`${log}-${index}`}>{log}</div>)}
        </div>
      </div>

      <div>
        <div className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Artifacts</div>
        <div className="space-y-1">
          {entries.map(([key, value]) => (
            <div key={key} className="flex items-center justify-between gap-3 rounded-sm border border-stone-200 px-2 py-1.5 text-xs">
              <span className="font-semibold">{key.replace("Path", "")}</span>
              <span className="truncate text-stone-500" title={value}>{value}</span>
            </div>
          ))}
          {entries.length === 0 && <div className="text-sm text-stone-500">No files received yet.</div>}
        </div>
      </div>

      <button
        onClick={onBranch}
        disabled={!canBranch}
        className="flex w-full items-center justify-center gap-2 rounded-sm border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold disabled:text-stone-400"
      >
        <GitFork size={15} />
        Branch from selected
      </button>
    </div>
  );
}

function DetailTerm({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-[0.16em] text-stone-500">{label}</dt>
      <dd className="mt-1 font-semibold text-neutral-950">{value}</dd>
    </div>
  );
}

function ComparisonTable({ experiments, bestExperimentId }: { experiments: ExperimentNode[]; bestExperimentId: string | null }) {
  return (
    <div className="overflow-hidden rounded-md border border-stone-300 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-stone-100 text-xs uppercase tracking-[0.16em] text-stone-600">
          <tr>
            <th className="px-3 py-3">Worker</th>
            <th className="px-3 py-3">Mode</th>
            <th className="px-3 py-3">Status</th>
            <th className="px-3 py-3">Loss</th>
            <th className="px-3 py-3">Params</th>
            <th className="px-3 py-3">Score</th>
          </tr>
        </thead>
        <tbody>
          {experiments.map((exp) => (
            <tr key={exp.id} className="border-t border-stone-100">
              <td className="px-3 py-3 font-semibold">
                {exp.id === bestExperimentId && <CheckCircle2 size={14} className="mr-1 inline text-emerald-700" />}
                {exp.agentName}
              </td>
              <td className="px-3 py-3">{displayMode(exp)}</td>
              <td className="px-3 py-3 capitalize">{exp.status}</td>
              <td className="px-3 py-3">{exp.metrics?.valLoss ?? "-"}</td>
              <td className="px-3 py-3">{exp.metrics?.paramCount ?? "-"}</td>
              <td className="px-3 py-3">{exp.metrics?.weightedScore ?? "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
