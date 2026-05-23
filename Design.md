# TinyLM Swarm Lab Design

TinyLM Swarm Lab is a local mission-control application for tiny language-model research. The local orchestrator owns state, schedules experiments, persists artifacts, compares results, and renders the worker fleet. Remote Managed Agent execution is treated as an execution mode, not as marketing copy.

## Visual Design

### Scene

An ML researcher at a desk in afternoon natural light, monitoring experiment progress on a laptop. Light theme, calm surfaces, information density when needed but never stacked cards for decoration.

### Register

Product UI. Design serves the task: start runs, watch workers, compare results, inspect artifacts.

### Color strategy

Restrained. Tinted cool neutrals (hue 255) with a single blue accent for selection and focus. Semantic greens, ambers, and reds for status only.

All colors use OKLCH. No pure black or white.

| Token | Role |
|---|---|
| `surface` | Page background |
| `surface-raised` | Panels, cards |
| `surface-sunken` | Stat cells, inset areas |
| `border` | Default borders |
| `ink` / `ink-muted` / `ink-faint` | Text hierarchy |
| `accent` | Primary actions, selection rings |
| `success` | Managed Agent, completed, best score |
| `warning` | Local fallback, notices |
| `danger` | Failed states |
| `terminal` | Log output blocks |

### Typography

- **UI**: Inter (400–700)
- **Data / logs**: JetBrains Mono
- Fixed rem scale: 11px labels, 13–15px body, 16px section titles
- Label pattern: uppercase, 0.06em tracking, `label-xs` class

### Layout

- Max content width: 1400px
- Main + sidebar: `1fr` + 320px on xl+
- Section spacing: 32px (`space-y-8`)
- Sticky top header with pill navigation
- No nested card grids; one panel level per section

### Components

Shared classes in `src/index.css`:

- `panel` / `panel-inset`: raised and sunken surfaces
- `btn-primary` / `btn-secondary`: actions
- `input-field`: form controls with accent focus ring
- `nav-tab` / `nav-tab-active`: header navigation
- `stat-cell`: dashboard metric tiles (no side-stripe borders)
- `badge-*`: execution mode and status pills
- `empty-state`: dashed placeholder
- `terminal-block`: monospace log output

### Motion

180ms ease-out transitions on hover and focus. Spinner for running states only.

### Bans

- Side-stripe accent borders on cards or metrics
- Gradient text
- Dark header + lime accent (removed)
- Duplicate section headers inside nested panels
- Hero-metric template (big number + gradient)

---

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

The frontend is organized around four views:
- `Dashboard`: objective, start/stop controls, fleet cards, efficiency map.
- `Playbench`: prompt inference against completed checkpoints.
- `Results`: comparison table and compiled model card.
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
