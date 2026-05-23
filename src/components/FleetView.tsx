import React from "react";
import { CheckCircle2, CircleDashed, Clock3, FileText, Loader2, XCircle } from "lucide-react";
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
  if (status === "running" || status === "evaluating") return <Loader2 size={13} className="animate-spin text-accent" />;
  if (status === "completed") return <CheckCircle2 size={13} className="text-success" />;
  if (status === "failed") return <XCircle size={13} className="text-danger" />;
  return <CircleDashed size={13} className="text-ink-faint" />;
}

function elapsedLabel(node: ExperimentNode) {
  const start = new Date(node.createdAt).getTime();
  const end = node.completedAt ? new Date(node.completedAt).getTime() : Date.now();
  if (!Number.isFinite(start)) return "—";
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
      <div className="empty-state">
        No workers yet. Configure a run in Setup and start it.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {displayedAgents.map((agent) => {
        const selected = selectedId === agent.id;
        const isManaged = agent.executionMode === "managed_agent" && agent.createdOnManagedAgent;
        const score = agent.metrics?.weightedScore;

        return (
          <button
            type="button"
            key={agent.id}
            onClick={() => onSelectExperiment(agent.id)}
            className={`group w-full rounded-lg border p-4 text-left transition-all duration-200 ${
              selected
                ? "border-accent bg-accent-soft/30 ring-2 ring-accent/20"
                : "border-border bg-surface-raised hover:border-border-strong hover:bg-surface-sunken/50"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium text-ink">{agent.agentName}</p>
                <p className="mt-0.5 truncate text-xs text-ink-faint">{agent.role}</p>
              </div>
              <span className={`badge shrink-0 ${isManaged ? "badge-success" : "badge-warning"}`}>
                {modeLabel(agent.executionMode)}
              </span>
            </div>

            <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-ink-muted">
              {agent.hypothesis}
            </p>

            {agent.latestLog && (
              <p className="mt-2 truncate text-xs text-ink-faint">
                {agent.latestLog}
              </p>
            )}

            <div className="mt-4 flex items-center gap-4 border-t border-border pt-3 text-xs text-ink-muted">
              <span className="flex items-center gap-1 capitalize">
                {statusIcon(agent.status)}
                {agent.status}
              </span>
              <span className="flex items-center gap-1">
                <Clock3 size={12} />
                {elapsedLabel(agent)}
              </span>
              <span className="tabular-nums font-medium text-ink">
                {score === undefined ? "—" : score}
              </span>
              <span className="ml-auto flex items-center gap-1">
                <FileText size={12} />
                {artifactCount(agent)}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
};
