# TinyLM Swarm Lab Progress

## Current Status

| Area | Status | Notes |
| :--- | :---: | :--- |
| Local orchestrator | Complete | Owns run state, scheduling, logs, best model, lineage, and artifact manifests. |
| Local fallback execution | Complete | Runs real CPU training code in child processes and writes artifacts under `runs/<runId>/<experimentId>/`. |
| Artifact contract | Complete | UI and backend now use `executionMode`, `latestLog`, metrics, and artifact manifest fields. |
| Gemini hypothesis generation | Complete with fallback | Uses Gemini 3.5 Flash when `GEMINI_API_KEY` is configured; otherwise uses static presets. |
| Managed Agent integration | Partial | Implemented against confirmed `agents.create` and `interactions.create` API shape, but not marked complete until a real account provisions a remote sandbox and returns artifacts. |
| UI redesign | Complete | Dashboard-first mission-control layout with fleet cards, side detail, results, and setup views. |
| Documentation | Complete | README and design docs now describe real architecture, fallback behavior, and limitations. |

## Verification

- [x] Dependencies installed with `npm install`.
- [x] TypeScript checked with `npm run lint`.
- [x] Production build passed with `npm run build`.
- [x] Browser demo run verified.

## Not Complete Yet

Managed Agent execution is not claimed as complete until all of the following are observed in a live run:
- a Managed Agent is provisioned,
- experiment code runs in its remote sandbox,
- artifacts are returned,
- UI worker card shows `Managed Agent`.

If any of those fail, the app must display `Local fallback`.
