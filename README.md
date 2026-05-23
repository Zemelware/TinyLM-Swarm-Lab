# TinyLM Swarm Lab

TinyLM Swarm Lab is a local research orchestrator for tiny language-model experiments. The local server owns run state, asks Gemini 3.5 Flash for experiment hypotheses, provisions workers, collects artifacts, compares results, and renders a mission-control dashboard.

The app defaults to **Managed Agent if available**. When Gemini Managed Agent execution succeeds, each worker runs code in a remote Antigravity-backed sandbox and returns an artifact bundle. If that path is unavailable or drops, the worker is labeled **Local fallback** and the same experiment runs locally on this computer. The UI does not label fallback runs as Managed Agents.

Artifacts are written under:

```text
runs/<runId>/<experimentId>/
```

## Current Model

The current training runner is a tiny character-level bigram language model:

- It learns next-character probabilities from a small corpus.
- It trains with real SGD and cross-entropy loss.
- It writes metrics, logs, notes, and a checkpoint.
- The Playbench samples text from `checkpoint.json`.

This is an MVP training target, not a nanoGPT-style transformer yet.

## Run Locally

Requirements:
- Node.js 20+
- npm

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Environment

Optional but recommended:

```bash
GEMINI_API_KEY=...
```

Without `GEMINI_API_KEY`, Gemini hypothesis generation uses static presets and all workers are labeled `Local fallback`.

With `GEMINI_API_KEY`, the app can request:
- Gemini 3.5 Flash for hypothesis generation and model-card drafting.
- Gemini Managed Agents via `agents.create` using `base_agent: "antigravity-preview-05-2026"`.
- Remote execution via `interactions.create` with an Antigravity remote environment.

Important Managed Agent note:

- Short remote executions work.
- In testing, synchronous Antigravity interactions can drop around the 60-second mark with `Connection error`.
- `background=true` is not currently accepted for `antigravity-preview-05-2026`.
- The app therefore keeps remote tasks compact and falls back locally when the remote call fails.

## Artifact Contract

Each experiment is represented as:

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
    checkpointPath?: string;
  };
  notes?: string;
  error?: string;
};
```

Workers write:

- `config.json`
- `metrics.json`
- `notes.md`
- `train.log`
- `checkpoint.json`
- optional `model_card.md`

