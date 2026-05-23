# TinyLM Swarm Lab Design

TinyLM Swarm Lab is a local mission-control application for tiny language-model research. The local orchestrator owns state, schedules experiments, persists artifacts, compares results, and renders the worker fleet. Remote Managed Agent execution is treated as an execution mode, not as marketing copy.

## Architecture

### Local Orchestrator

Files:
- `server.ts`
- `src/sandbox/orchestrator.ts`
- `src/sandbox/director.ts`

Responsibilities:
- Create run IDs and experiment IDs.
- Persist artifacts under `runs/<runId>/<experimentId>/`.
- Ask Gemini 3.5 Flash for experiment hypotheses when an API key is configured.
- Assign workers in either `managed_agent` or `local_fallback` mode.
- Track logs, metrics, current winner, lineage, and Pareto frontier.
- Schedule child branches from completed parents.

### Managed Agent Worker

File:
- `src/sandbox/managed_agents.ts`

Confirmed Gemini API behavior used:
- Saved agents can be created with `client.agents.create`.
- The Antigravity managed agent is invoked as `antigravity-preview-05-2026`.
- Remote sandbox execution uses `client.interactions.create` with `environment: "remote"`.
- Inline environment sources can mount files such as `.agents/AGENTS.md` and `.agents/skills/.../SKILL.md`.
- Environment files persist across interactions when reusing an `environment_id`, but this app currently performs one-shot experiment dispatch.

Managed Agent support is not marked complete unless:
- the agent is created,
- code executes in the remote sandbox,
- artifacts are returned,
- UI state shows `Managed Agent`.

If any step fails or a remote artifact bundle is not returned within the run budget, the worker records `managedAgentError`, switches to `Local fallback`, and runs local code. The baseline control experiment always runs locally so it cannot block Managed Agent specialist dispatch.

### Local Fallback Worker

File:
- `src/sandbox/runner.ts`

The fallback worker is real execution, not generated metrics. It runs a CPU character-bigram trainer in a child process, writes `config.json`, `metrics.json`, `notes.md`, `train.log`, and `checkpoint.json`, then the orchestrator computes `weightedScore`.

## Artifact Contract

Every experiment is represented by:

```ts
type ExperimentArtifact = {
  experimentId: string;
  agentId: string;
  executionMode: "managed_agent" | "local_fallback";
  status: "queued" | "running" | "evaluating" | "completed" | "failed";
  hypothesis: string;
  config: Record<string, unknown>;
  metrics: {
    valLoss: number;
    bitsPerCharacter?: number;
    evalScore?: number;
    paramCount: number;
    runtimeMs: number;
    weightedScore: number;
  } | null;
  latestLog: string;
  artifactManifest: {
    configPath?: string;
    metricsPath?: string;
    notesPath?: string;
    trainLogPath?: string;
    modelCardPath?: string;
  };
  notes?: string;
  error?: string;
};
```

## UI Structure

The frontend is organized around three views:
- `Dashboard`: objective, start/stop controls, fleet cards, current best model, experiment tree, Pareto frontier.
- `Results`: final model card, winning lineage, comparison table.
- `Setup`: objective, dataset, agent count, execution mode, and budget.

Worker detail lives in a side panel:
- hypothesis,
- execution mode,
- Managed Agent status/error,
- latest logs,
- metrics,
- artifact paths.

## Copy Rules

- Use `Managed Agent` only when `createdOnManagedAgent === true`.
- Use `Local fallback` for local child-process workers.
- Do not describe Gemini text generation as training execution.
- Do not fabricate weights or metrics as a Managed Agent result.
