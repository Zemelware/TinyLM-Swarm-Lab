/**
 * @file server.ts
 * @description Central Express server hosting the API pathways of the Swarm Lab orchestrator.
 * It coordinates real-time state pooling of live experiments, schedules background child-processes,
 * serves as the proxy gateway to the server-side Gemini 3.5 Flash director, and manages the Vite bundle.
 *
 * Use Cases:
 * 1. GET /api/swarm/status: Poll the running state of the swarm, agent fleets, and Pareto points.
 * 2. POST /api/swarm/start: Kickoff a new research run, query Gemini for hypotheses, and schedule executions.
 * 3. POST /api/swarm/branch: Fork an existing successful model node, generate child hypotheses, and train it.
 * 4. POST /api/swarm/generate_model_card: Synthesize results into a publication-ready Hugging Face document.
 * 5. POST /api/swarm/test_eval: Test a finished model checkpoint with next-token completions.
 */

import express from "express";
import path from "path";
import * as fs from "fs";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";

// Load dotenv environment parameters
dotenv.config();

// Imports from local modules (esbuild resolves relative typescript bundles natively)
import { CENTRAL_CONFIG, getDatasetById } from "./src/config.js";
import {
  getActiveRun,
  resetSwarmRun,
  createExperimentNode,
  executeExperiment,
  stopActiveRun,
  ExperimentNode,
  SwarmRun,
  addOrchestratorLog,
  ExecutionMode
} from "./src/sandbox/orchestrator.js";
import {
  generateInitialHypotheses,
  branchHypothesisFromParent,
  generateFinalModelCard
} from "./src/sandbox/director.js";
import {
  getRegisteredAgents,
  initializeSpecialistFleet,
  clearAgentsRegistry
} from "./src/sandbox/managed_agents.js";

const app = express();
const PORT = 3000;

app.use(express.json());

// Global function activity logger
function serverLog(endpoint: string, method: string, requestBody: any) {
  console.log(`[ROUTE_LOG] [${new Date().toISOString()}] ${method} ${endpoint} - Payload: ${JSON.stringify(requestBody)}`);
}

// Ensure the local runs workspace is established
const runsPath = path.join(process.cwd(), "runs");
if (!fs.existsSync(runsPath)) {
  fs.mkdirSync(runsPath);
}

function loadCheckpoint(checkpointFile: string) {
  if (!fs.existsSync(checkpointFile)) {
    return null;
  }

  const raw = fs.readFileSync(checkpointFile, "utf8");
  const parsed = JSON.parse(raw);
  const vocab = parsed?.vocab;
  const charToIndex = parsed?.charToIndex;
  const weights = parsed?.weights;

  if (!Array.isArray(vocab) || vocab.length === 0 || !charToIndex || !Array.isArray(weights)) {
    throw new Error("checkpoint.json exists but does not contain vocab, charToIndex, and weights.");
  }

  return { vocab, charToIndex, weights };
}

// API ROUTE 1: Poll active swarm state tree and agent dashboards
app.get("/api/swarm/status", (req, res) => {
  serverLog("/api/swarm/status", "GET", null);
  try {
    const run = getActiveRun();
    const managedAgentsList = getRegisteredAgents();
    res.json({
      ...run,
      managedAgents: managedAgentsList
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// API ROUTE 2: Start a brand-new parallel swarm research project
app.post("/api/swarm/start", async (req, res) => {
  const { objective, datasetId, paramBudget, timeBudget, mode, numAgents } = req.body;
  serverLog("/api/swarm/start", "POST", { objective, datasetId, paramBudget, timeBudget, mode, numAgents });

  try {
    // 1. Reset run database and create baseline model
    const run = resetSwarmRun(objective, datasetId, paramBudget, timeBudget);
    const datasetObj = getDatasetById(run.targetDatasetId);

    // Respond immediately to the frontend so the client enters the polling dashboard state
    res.json({ status: "initiated", runId: run.id });

    // 2. Fetch professional agent hypotheses from Gemini 3.5 Flash server-side
    const numAgentsVal = Number(numAgents) || 4;
    const requestedMode: ExecutionMode = mode === "managed_agent" ? "managed_agent" : "local_fallback";
    console.log(`[INFO] Querying Gemini Flash for experiment hypotheses. Count target: ${numAgentsVal}`);
    addOrchestratorLog(`Generating ${numAgentsVal} experiment hypotheses with Gemini 3.5 Flash.`);
    const configBoundaries = "Boundaries imposed on agents: numLayers (1-4), numHeads (1-8), embedDim (8-64), learningRate (0.001-0.5), batchSize (8-64), epochs (2-6).";
    addOrchestratorLog(configBoundaries);
    
    // Call AI
    clearAgentsRegistry();
    const hypothesesList = await generateInitialHypotheses(run.objective, numAgentsVal);
    addOrchestratorLog(`Received ${hypothesesList.length} experiment briefs from Gemini.`);

    const provisionedFleet = requestedMode === "managed_agent"
      ? await initializeSpecialistFleet(hypothesesList)
      : hypothesesList.map((hyp: any, idx: number) => ({
          id: `local-agent-${idx + 1}`,
          name: hyp.name,
          role: hyp.role,
          systemInstruction: "",
          status: "not_requested" as const,
          createdOnManagedAgent: false,
          createdOnCloud: false
        }));
    provisionedFleet.forEach(agent => {
      const modeLabel = agent.createdOnManagedAgent ? "Managed Agent" : "Local fallback";
      addOrchestratorLog(`${modeLabel} assigned: ${agent.name} (${agent.role}). Status: ${agent.status}.`);
    });

    // 3. Register nodes in the experiments queue
    const queueIds: string[] = [];
    hypothesesList.forEach((hyp, idx) => {
      const id = `exp_${run.id}_agent_${idx + 1}`;
      const mappedAgent = provisionedFleet[idx];
      createExperimentNode({
        id,
        parentId: `exp_${run.id}_baseline`, // Everyone descends from the initial baseline model card
        agentName: hyp.name,
        agentId: mappedAgent?.id,
        executionMode: mappedAgent?.createdOnManagedAgent ? "managed_agent" : "local_fallback",
        createdOnManagedAgent: Boolean(mappedAgent?.createdOnManagedAgent),
        managedAgentStatus: mappedAgent?.status || "not_requested",
        managedAgentError: (mappedAgent as any)?.errorDetails,
        role: hyp.role,
        hypothesis: hyp.hypothesis,
        datasetId: run.targetDatasetId,
        hyperparameters: hyp.hyperparameters,
        notes: hyp.notes
      });
      addOrchestratorLog(`Worker registered: ${hyp.name}. Hypothesis: ${hyp.hypothesis}`);
      queueIds.push(id);
    });

    addOrchestratorLog(`Scheduler active. Queue size: ${queueIds.length + 1} experiments including baseline.`);

    // 4. Kickoff asynchronous background queue executions
    // Train the baseline control benchmark first, then run all specialists concurrently in parallel
    (async () => {
      const baselineId = `exp_${run.id}_baseline`;
      addOrchestratorLog(`Starting baseline experiment ${baselineId}.`);
      await executeExperiment(baselineId, datasetObj, "local_fallback");

      addOrchestratorLog(`Starting ${queueIds.length} worker experiments.`);

      // Execute all specialist agent training experiments concurrently in parallel
      await Promise.all(
        queueIds.map(async (id) => {
          if (run.status !== "running") return;
          const currentExp = run.experiments[id];
          addOrchestratorLog(`Starting worker ${currentExp?.agentName || id}.`);
          try {
            await executeExperiment(id, datasetObj, requestedMode);
          } catch (err: any) {
            if (currentExp) {
              currentExp.status = "failed";
              currentExp.error = err.message;
              currentExp.latestLog = err.message;
            }
            addOrchestratorLog(`Execution failed for ${currentExp?.agentName || id}: ${err.message}`);
          }
        })
      );

      // Automatically complete study once all queue items are evaluated
      run.status = "completed";
      const leaderNode = run.experiments[run.bestExperimentId || ""];
      addOrchestratorLog(`Study completed. Current best model: ${leaderNode?.agentName || "none"} with score ${leaderNode?.metrics?.weightedScore?.toFixed(1) || 0}.`);
      console.log(`[INFO] Swarm Run ${run.id} finished successfully. Best agent model: ${run.bestExperimentId}`);
    })();

  } catch (err: any) {
    console.error(`[ERROR] Failed to start swarm run: ${err.message}`);
    // Non-blocking fallback
  }
});

app.post("/api/swarm/stop", (req, res) => {
  serverLog("/api/swarm/stop", "POST", req.body);
  try {
    const run = stopActiveRun();
    res.json({ status: run.status, runId: run.id });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// API ROUTE 3: Branch and evolve downstream configurations from a finished parent
app.post("/api/swarm/branch", async (req, res) => {
  const { parentId, mode } = req.body;
  serverLog("/api/swarm/branch", "POST", { parentId, mode });

  try {
    const run = getActiveRun();
    const parentNode = run.experiments[parentId];
    if (!parentNode || !parentNode.metrics) {
      return res.status(400).json({ error: "Parent node is missing or training is incomplete." });
    }

    const requestedMode: ExecutionMode = mode === "managed_agent" ? "managed_agent" : "local_fallback";
    addOrchestratorLog(`Branch requested from parent ${parentId}.`);
    const childId = `exp_${run.id}_child_${Date.now().toString().slice(-4)}`;
    res.json({ status: "branching_enqueued", childId });

    // Ask Gemini to formulate an evolved hypothesis matching the parent performance
    console.log(`[INFO] Suggesting evolved machine-learning settings using parents results...`);
    addOrchestratorLog(`Generating follow-up hypothesis from parent valLoss ${parentNode.metrics.valLoss}.`);
    
    const childHyp = await branchHypothesisFromParent({
      id: parentNode.id,
      hyperparameters: parentNode.hyperparameters,
      metrics: parentNode.metrics,
      hypothesis: parentNode.hypothesis
    });

    // Register child experiment
    createExperimentNode({
      id: childId,
      parentId: parentNode.id,
      agentName: childHyp.name,
      role: childHyp.role,
      hypothesis: childHyp.hypothesis,
      datasetId: run.targetDatasetId,
      hyperparameters: childHyp.hyperparameters,
      notes: childHyp.notes
    });

    addOrchestratorLog(`Child experiment registered: ${childHyp.name} (${childHyp.role}).`);

    // Run child training asynchronously
    const datasetObj = getDatasetById(parentNode.datasetId);
    (async () => {
      addOrchestratorLog(`Starting child worker ${childId}.`);
      await executeExperiment(childId, datasetObj, requestedMode);
    })();

  } catch (err: any) {
    addOrchestratorLog(`Branch failed: ${err.message}`);
    console.error(`[ERROR] Evolving branch failed: ${err.message}`);
  }
});

// API ROUTE 4: Generate rich publishing-ready HF Model Card using Gemini
app.post("/api/swarm/generate_model_card", async (req, res) => {
  const { championId } = req.body;
  serverLog("/api/swarm/generate_model_card", "POST", { championId });

  try {
    const run = getActiveRun();
    const championNode = run.experiments[championId];
    if (!championNode) {
      return res.status(404).json({ error: "Champion model not found." });
    }

    addOrchestratorLog(`Model card requested for ${championId}.`);

    const allExps = Object.values(run.experiments);
    console.log(`[INFO] Prompting Google Gemini to synthesize HF model card...`);
    const cardMarkdown = await generateFinalModelCard(run.objective, championNode, allExps);

    addOrchestratorLog(`Model card draft returned by Gemini Flash.`);
    res.json({ markdown: cardMarkdown });
  } catch (err: any) {
    addOrchestratorLog(`Model card generation failed: ${err.message}`);
    res.status(500).json({ error: err.message });
  }
});

// API ROUTE 5: Test a trained model checkpoint with text generations or next-character predictions
app.post("/api/swarm/test_eval", (req, res) => {
  const { experimentId, promptText, length } = req.body;
  serverLog("/api/swarm/test_eval", "POST", { experimentId, promptText, length });

  try {
    const run = getActiveRun();
    const node = run.experiments[experimentId];
    if (!node) {
      return res.status(404).json({ error: "Model experiment not found." });
    }

    const targetLength = Math.min(250, length || 100);
    const runFolder = path.join(process.cwd(), "runs", run.id, experimentId);
    const checkpointFile = path.join(runFolder, "checkpoint.json");
    const checkpointCandidates = [
      node.artifactManifest?.checkpointPath
        ? path.join(process.cwd(), node.artifactManifest.checkpointPath)
        : null,
      checkpointFile
    ].filter(Boolean) as string[];
    const resolvedCheckpoint = checkpointCandidates.find((candidate) => fs.existsSync(candidate));

    let generated = "";
    const checkpoint = resolvedCheckpoint ? loadCheckpoint(resolvedCheckpoint) : null;

    if (checkpoint) {
      console.log(`[INFO] Querying learned checkpoint file on disk: ${resolvedCheckpoint}`);
      const { vocab, charToIndex, weights } = checkpoint;
      const vocabSize = vocab.length;

      let current = promptText ? promptText[promptText.length - 1] : " ";
      generated = promptText || "";

      // Function to get softmax probability index
      const softmaxIndex = (logitsList: number[]) => {
        const exps = logitsList.map(v => Math.exp(v));
        const sum = exps.reduce((a, b) => a + b, 0);
        const probs = exps.map(v => v / (sum || 1));
        
        // Sampling
        const r = Math.random();
        let cumulative = 0;
        for (let i = 0; i < probs.length; i++) {
          cumulative += probs[i];
          if (r < cumulative) return i;
        }
        return probs.length - 1;
      };

      for (let i = 0; i < targetLength; i++) {
        const idx = charToIndex[current] ?? Math.floor(Math.random() * vocabSize);
        const logits = weights[idx] || Array(vocabSize).fill(0);
        const nextIdx = softmaxIndex(logits);
        const nextChar = vocab[nextIdx];
        generated += nextChar;
        current = nextChar;
      }
    } else {
      return res.status(409).json({
        code: "CHECKPOINT_UNAVAILABLE",
        error: `No checkpoint artifact is available for ${experimentId}. This result has metrics, but the playbench can only sample models that produced checkpoint.json.`
      });
    }

    res.json({ generatedText: generated });
  } catch (err: any) {
    res.status(500).json({
      code: "CHECKPOINT_INVALID",
      error: err.message
    });
  }
});

// Configure Vite integration for dev server or static static file delivery
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    console.log(`[VITE] Starting development server integration...`);
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    console.log(`[PROD] Directing statically served static assets under /dist...`);
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[SERVER_RUNNING] TinyLM Swarm Lab listening on http://localhost:${PORT}`);
  });
}

startServer();
export default app;
