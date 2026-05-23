# TinyLM Swarm Lab

TinyLM Swarm Lab is a local research orchestrator for tiny language-model experiments. The local server owns run state, asks Gemini 3.5 Flash for experiment hypotheses, assigns workers, executes or dispatches training code, collects artifacts, and renders a mission-control dashboard.

The current reliable execution path is **Local fallback**: each worker runs real CPU training code on this computer and writes artifacts under `runs/<runId>/<experimentId>/`. Managed Agent support is implemented only against the confirmed Gemini Interactions/Antigravity API shape and falls back honestly when unavailable.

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

Optional:

```bash
GEMINI_API_KEY=...
```

Without `GEMINI_API_KEY`, Gemini hypothesis generation uses static presets and all workers are labeled `Local fallback`.

With `GEMINI_API_KEY`, the app can request:
- Gemini 3.5 Flash for hypothesis generation and model-card drafting.
- Gemini Managed Agents via `agents.create` using `base_agent: "antigravity-preview-05-2026"`.
- Remote execution via `interactions.create` with an Antigravity remote environment.

If the account, SDK, tier, or preview API rejects Managed Agent calls, the worker is marked `Local fallback` and local training code runs instead.

## Demo Script

1. Go to `Setup`.
2. Keep execution mode as `Local fallback`.
3. Choose a dataset and agent count.
4. Click `Start run`.
5. Watch worker cards move from queued to running to completed.
6. Open an agent detail panel and inspect artifact paths.
7. Confirm files exist under `runs/<runId>/<experimentId>/`.
8. Go to `Results` to compare scores or compile a model card if Gemini is configured.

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
  };
  notes?: string;
  error?: string;
};
```

Local workers also write `checkpoint.json` for the playground sampler.

## Known Limitations

- Run state is in memory; artifacts persist on disk.
- Managed Agents are preview API surface and may fail by account/tier/region.
- There is no direct artifact download endpoint for Managed Agent sandbox files yet; the current remote path asks the agent to return an artifact bundle after executing code.
- The local model is a tiny character-level bigram trainer, not a full transformer.
