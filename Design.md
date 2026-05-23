# TinyLM Swarm Lab Architecture & Design

TinyLM Swarm Lab is an AI-powered visual research environment that coordinates parallel agents testing hypotheses on efficient small language models under strict constraints. It implements an Express server as an Orchestrator and manages child processes running authentic, deterministic JavaScript/TypeScript model training loops. The dashboard visualizes these sandboxes, logs, code, metrics, and Pareto frontiers in real time.

---

## 1. Core Architectural Pillars

### A. The Local Orchestrator Backend (`/server.ts`, `/src/sandbox/orchestrator.ts`)
The orchestrator server acts as the central coordinator that:
- Holds the running swarm experiment state in memory (with structured state backup to JSON databases).
- Selects parent branches to fork from, and prompts Gemini 3.5 Flash to generate downstream child hypotheses.
- Controls resource limits (maximum thread count, CPU time budgets) by queuing and launching sandboxed runs.

### B. The Independent agent sandboxes (`/src/sandbox/runner.ts`)
Each agent acts as a dedicated research computer. Under the hood, this corresponds to:
- An isolated workspace folder containing dataset corpus text (`data.txt`), historical run configs, standard scripts, and runtime logs.
- Spawning a real, separate Node process of `/src/sandbox/runner.ts` that runs a real training epochs loop on a character bigram model or miniature multi-layer token transition network.
- The process writes output to `train.log` and outputs its final validation metrics, bits-per-character loss, and size info to `metrics.json`.

### C. The Gemini 3.5 Flash Director (`/src/sandbox/director.ts`)
All Gemini invocations are handled exclusively server-side. Key tasks include:
- Generating the initially diverse hypotheses based on the selected objective and constraint profiles.
- Acting as the agent's internal thought advisor to formulate precise coding configurations and a short explanatory `notes.md` from the results.
- Generating a rich markdown Model Card detailing the training setups, evaluation outcomes, and evolutionary lineage of the champion TinyLM.

### D. The Frontend Fleet Control Room (`/src/App.tsx`, `/src/components/*`)
The web frontend renders a tabbed interactive control workspace categorized as follows:
1. **Control Room & Concepts**: Setup form containing target objective parameters with a **dynamic slider to choice between 2 and 8 sandboxed Managed Agents**, alongside an interactive **Neural Net Primer glossary** clarifying key ML concepts (Bigram layers, validation loss, BPC, and Pareto frontiers) for newcomers.
2. **Orchestrator Console (Cognitive Trace)**: Real-time telemetry feed charting the exact cognitive, scheduling, and Prompt formulation steps of the LLM Director. Features comprehensive search/grep, logs filtering presets (All, Prompts, Configs, Runs, Failures), and static visual reasonings templates of parent-child mutation prompting.
3. **Discovery Fleet**: Grid cards detailing each researcher machine (CPU load, step logs, metric trends, active hypothesis status).
4. **Evolution Lineage Tree**: An SVG-powered interactive layout mapping the parent-hypothesis node branching history, showing nodes changing from queued to evaluating and successful.
5. **Pareto Efficiency Plot**: Dynamic scatter graph mapping *Validation Loss (Bits per Character)* vs *Parameter Count*, outlining the optimal-frontier curve.
6. **Model Lab & Sandbox**: Sideward code differentials inspector, dynamic terminal logs viewer, agent hypothesis notes, and character-by-character prediction play-bench.

---

## 2. Shared Data Models & State Contracts

### Experiment Configuration Schema
```json
{
  "id": "exp_002",
  "parentId": "exp_001",
  "status": "training" | "completed" | "failed" | "queued",
  "agentName": "Dr. Flash-Architect",
  "hypothesis": "RMSNorm layer structure allows higher learning rates on TinyStories",
  "hyperparameters": {
    "numLayers": 3,
    "numHeads": 4,
    "embedDim": 32,
    "learningRate": 0.015,
    "batchSize": 16,
    "epochs": 10
  },
  "metrics": {
    "valLoss": 2.15,
    "bitsPerCharacter": 3.10,
    "paramCount": 2400,
    "runtimeMs": 3500
  },
  "notes": "Decreased loss significantly due to stabilized gradients in the first three epochs.",
  "logs": [
    "Initializing character vocab...",
    "Epoch 1/10 | Train Loss: 2.85 | Val Loss: 2.90",
    "Epoch 10/10 | Train Loss: 2.10 | Val Loss: 2.15"
  ]
}
```

---

## 3. Mandatory Coding Guidelines

### Centralized Config File (`/src/config.ts`)
- Configures default dataset texts, supported Gemini model aliases (`gemini-3.5-flash`), default training dimensions, constraints, and mock delay behaviors so that runs can also be simulated instantly for live-demo environments.

### Logging Directives
All function endpoints, processing blocks, and Gemini API calls must log activity server-side with structured console logs containing:
- Function name
- Parameters passed
- Outputs or results returned (removing bulk binary/base64 payload data)

---

## 4. Run Mechanics (Real vs. Demo Preset Mode)
To ensure robust, high-fidelity live presentations, the lab operates in two modes:
1. **Real Running Mode**: Executes real background Node process forks. Adjusts learning parameters of a real vocab array, generates a model state, and evaluates it.
2. **Demo Quick Mode**: Rapidly simulates full swarm development under 30 seconds, generating high-quality logs, notes, code profiles, and metric results.

---

## 5. Google GenAI Managed Agents Integration

To support sophisticated hypothesis generation and experiment orchestration, the platform implements **Google GenAI Managed Agents**:
- **Dynamic Registration (`ai.agents.create`)**: At swarm launch, specialized persona profiles created by Gemini (e.g. Dr. Float-Architect, Astra-Regularizer) are dynamically provisioned as managed agent instances on Google GenAI service endpoints.
- **Interactions Pipeline (`ai.interactions.create`)**: Live researcher reasoning and model reviews are executed using the modern Google GenAI interactions API namespace.
- **Dedicated Agent Experiment Execution**: Rather than delegating training to uniform backend scripts, each individual experiment is dispatched directly into the respective Managed Agent's resource container. Using precise prompting, the specialized agent executes the Character-Level Bigram Neural Network training, computes loss gradients, logs progress outputs, and returns full parameters, vocabularies, and transition weights inside an enclosed JSON block.
- **Checkpoint Portability & Live Playgrounds**: The orchestrator intercepts the agent's textual response, extracts the JSON weights matrix, and writes it directly as `checkpoint.json` inside the sandbox workspace directory. This allows the client-side Model Lab to run real-time next-character completions powered exclusively by the floating-point transition matrices trained on the agent's resources.
- **Resilient Fallbacks**: If API key tiering or enterprise constraints limit Vertex resource creation, the system flags a warning to the Orchestrator Console and spins up a local agent simulation utilizing standard Gemini generation injected with the agent's unique context, maintaining absolute simulation fidelity. Both normal and fallback agent lifecycles are monitored in real time on the **Active Managed Agents Fleet** console.

