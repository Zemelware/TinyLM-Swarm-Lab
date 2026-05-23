import React from "react";
import { CheckCircle2, CircleDashed, Clock3, FileText, HardDrive, Loader2, XCircle } from "lucide-react";
import { ExperimentNode } from "../types.js";

interface FleetViewProps {
  experiments: ExperimentNode[];
  selectedId: string | null;
  onSelectExperiment: (id: string) => void;
}

function modeLabel(mode: ExperimentNode["executionMode"]) {
  return mode === "managed_agent" ? "Managed Agent" : "Local fallback";
}

function statusIcon(status: ExperimentNode["status"]) {
  if (status === "running" || status === "evaluating") return <Loader2 size={14} className="animate-spin" />;
  if (status === "completed") return <CheckCircle2 size={14} />;
  if (status === "failed") return <XCircle size={14} />;
  return <CircleDashed size={14} />;
}

function elapsedLabel(node: ExperimentNode) {
  const start = new Date(node.createdAt).getTime();
  const end = node.completedAt ? new Date(node.completedAt).getTime() : Date.now();
  if (!Number.isFinite(start)) return "pending";
  return `${Math.max(0, Math.round((end - start) / 1000))}s`;
}

function artifactCount(node: ExperimentNode) {
  return Object.values(node.artifactManifest || {}).filter(Boolean).length;
}

export const FleetView: React.FC<FleetViewProps> = ({
  experiments,
  selectedId,
  onSelectExperiment
}) => {
  const displayedAgents = experiments.filter((experiment) => experiment.parentId !== null);

  if (displayedAgents.length === 0) {
    return (
      <div className="rounded border border-dashed border-stone-300 bg-stone-50 p-10 text-center text-sm text-stone-500">
        No workers yet. Start a run from Setup.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
      {displayedAgents.map((agent) => {
        const selected = selectedId === agent.id;
        const mode = modeLabel(agent.executionMode);
        const isManaged = agent.executionMode === "managed_agent" && agent.createdOnManagedAgent;
        const score = agent.metrics?.weightedScore;

        return (
          <button
            type="button"
            key={agent.id}
            onClick={() => onSelectExperiment(agent.id)}
            className={`group w-full rounded-md border bg-white p-4 text-left shadow-sm transition ${
              selected ? "border-neutral-950 ring-2 ring-lime-300" : "border-stone-200 hover:border-neutral-500"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate font-semibold text-neutral-950">{agent.agentName}</span>
                  {agent.parentId === null && (
                    <span className="rounded-sm bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-stone-600">
                      Baseline
                    </span>
                  )}
                </div>
                <div className="mt-0.5 truncate text-xs text-stone-500">{agent.role}</div>
              </div>

              <div className={`flex shrink-0 items-center gap-1 rounded-sm border px-2 py-1 text-[11px] font-semibold ${
                isManaged
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-amber-300 bg-amber-50 text-amber-900"
              }`}>
                <HardDrive size={12} />
                {mode}
              </div>
            </div>

            <div className="mt-4 grid gap-2">
              <p className="line-clamp-2 min-h-10 text-sm leading-5 text-neutral-800">{agent.hypothesis}</p>
              <div className="rounded-sm bg-stone-50 px-3 py-2 text-xs text-stone-600">
                {agent.latestLog || "Waiting for first milestone."}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-4 gap-2 border-t border-stone-100 pt-3 text-xs">
              <div>
                <div className="flex items-center gap-1 font-semibold capitalize text-neutral-900">
                  {statusIcon(agent.status)}
                  {agent.status}
                </div>
                <div className="mt-1 text-[11px] text-stone-500">status</div>
              </div>
              <div>
                <div className="flex items-center gap-1 font-semibold text-neutral-900">
                  <Clock3 size={14} />
                  {elapsedLabel(agent)}
                </div>
                <div className="mt-1 text-[11px] text-stone-500">elapsed</div>
              </div>
              <div>
                <div className="font-semibold text-neutral-900">{score === undefined ? "pending" : score}</div>
                <div className="mt-1 text-[11px] text-stone-500">score</div>
              </div>
              <div>
                <div className="flex items-center gap-1 font-semibold text-neutral-900">
                  <FileText size={14} />
                  {artifactCount(agent)}
                </div>
                <div className="mt-1 text-[11px] text-stone-500">files</div>
              </div>
            </div>

            <div className="mt-3 truncate text-[11px] text-stone-400">
              Parent branch: {agent.parentId || "root"}
            </div>
          </button>
        );
      })}
    </div>
  );
};
