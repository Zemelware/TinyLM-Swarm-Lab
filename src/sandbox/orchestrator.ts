import * as fs from "fs";
import * as path from "path";
import { spawn } from "child_process";
import { CENTRAL_CONFIG, calculateWeightedScore, TrainingDataset, Hyperparameters } from "../config.js";
import { createManagedAgent, executeManagedAgentExperiment } from "./managed_agents.js";

export type ExecutionMode = "managed_agent" | "local_fallback";
export type ExperimentStatus = "queued" | "running" | "evaluating" | "completed" | "failed";

export interface ExperimentMetrics {
  valLoss: number;
  bitsPerCharacter?: number;
  evalScore?: number;
  paramCount: number;
  runtimeMs: number;
  weightedScore: number;
}

export interface ArtifactManifest {
  configPath?: string;
  metricsPath?: string;
  notesPath?: string;
  trainLogPath?: string;
  modelCardPath?: string;
  checkpointPath?: string;
}

export interface ExperimentArtifact {
  experimentId: string;
  agentId: string;
  executionMode: ExecutionMode;
  status: ExperimentStatus;
  hypothesis: string;
  config: Record<string, unknown>;
  metrics: ExperimentMetrics | null;
  latestLog: string;
  artifactManifest: ArtifactManifest;
  notes?: string;
  error?: string;
}

export interface ExperimentNode extends ExperimentArtifact {
  id: string;
  parentId: string | null;
  agentName: string;
  role: string;
  datasetId: string;
  hyperparameters: Hyperparameters;
  logs: string[];
  createdAt: string;
  completedAt?: string;
  createdOnManagedAgent: boolean;
  managedAgentStatus: "not_requested" | "provisioning" | "active" | "unavailable" | "failed";
  managedAgentError?: string;
}

export interface SwarmRun {
  id: string;
  objective: string;
  targetDatasetId: string;
  paramBudget: number;
  timeBudget: number;
  status: "idle" | "running" | "completed" | "failed";
  experiments: Record<string, ExperimentNode>;
  bestExperimentId: string | null;
  startedAt: string | null;
  orchestratorLogs?: string[];
}

let activeRun: SwarmRun = {
  id: "run_01",
  objective: "Find the best language-model recipe under 10M parameters and 3-minute training budget.",
  targetDatasetId: "tinystories_reasoning",
  paramBudget: CENTRAL_CONFIG.constraints.defaultParamBudget,
  timeBudget: CENTRAL_CONFIG.constraints.defaultTimeBudget,
  status: "idle",
  experiments: {},
  bestExperimentId: null,
  startedAt: null,
  orchestratorLogs: []
};

function logInfo(functionName: string, params: Record<string, unknown>, message: string) {
  console.log(`[INFO] [${new Date().toISOString()}] ${functionName} ${JSON.stringify(params)} ${message}`);
}

export function addOrchestratorLog(message: string): void {
  if (!activeRun.orchestratorLogs) activeRun.orchestratorLogs = [];
  const timestamp = new Date().toISOString();
  activeRun.orchestratorLogs.push(`[${timestamp}] ${message}`);
  console.log(`[ORCHESTRATOR] ${message}`);
}

function runRoot(runId = activeRun.id) {
  return path.join(process.cwd(), "runs", runId);
}

function experimentRoot(experimentId: string, runId = activeRun.id) {
  return path.join(runRoot(runId), experimentId);
}

function ensureExperimentDir(experimentId: string): string {
  const dir = experimentRoot(experimentId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function relativeToCwd(absPath: string): string {
  return path.relative(process.cwd(), absPath);
}

function writeArtifactInputs(node: ExperimentNode, datasetObj: TrainingDataset): ArtifactManifest {
  const dir = ensureExperimentDir(node.id);
  const configPath = path.join(dir, "config.json");
  const dataPath = path.join(dir, "data.txt");
  const notesPath = path.join(dir, "notes.md");
  const trainLogPath = path.join(dir, "train.log");
  const metricsPath = path.join(dir, "metrics.json");

  const config = {
    ...node.hyperparameters,
    experimentId: node.id,
    agentId: node.agentId,
    hypothesis: node.hypothesis,
    datasetId: node.datasetId,
    executionMode: node.executionMode
  };

  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  fs.writeFileSync(dataPath, datasetObj.sampleText);
  fs.writeFileSync(notesPath, `# ${node.agentName}\n\n${node.hypothesis}\n\n${node.notes || ""}\n`);
  if (!fs.existsSync(trainLogPath)) fs.writeFileSync(trainLogPath, "");
  if (!fs.existsSync(metricsPath)) fs.writeFileSync(metricsPath, "{}");

  return {
    configPath: relativeToCwd(configPath),
    metricsPath: relativeToCwd(metricsPath),
    notesPath: relativeToCwd(notesPath),
    trainLogPath: relativeToCwd(trainLogPath)
  };
}

function updateNodeLog(node: ExperimentNode, line: string) {
  node.latestLog = line;
  node.logs.push(line);
}

function finalizeMetrics(node: ExperimentNode, rawMetrics: any): ExperimentMetrics {
  const valLoss = Number(rawMetrics.valLoss);
  const paramCount = Number(rawMetrics.paramCount);
  const runtimeMs = Number(rawMetrics.runtimeMs);
  const bitsPerCharacter = rawMetrics.bitsPerCharacter === undefined ? undefined : Number(rawMetrics.bitsPerCharacter);
  const weightedScore = calculateWeightedScore(valLoss, paramCount, runtimeMs / 1000);
  return {
    valLoss,
    bitsPerCharacter,
    paramCount,
    runtimeMs,
    weightedScore
  };
}

export function resetSwarmRun(objective: string, datasetId: string, paramBudget: number, timeBudget: number): SwarmRun {
  const runId = `run_${Date.now()}`;
  activeRun = {
    id: runId,
    objective: objective || "Optimize a tiny character-level language model under a strict CPU budget.",
    targetDatasetId: datasetId || "tinystories_reasoning",
    paramBudget: paramBudget || CENTRAL_CONFIG.constraints.defaultParamBudget,
    timeBudget: timeBudget || CENTRAL_CONFIG.constraints.defaultTimeBudget,
    status: "running",
    experiments: {},
    bestExperimentId: null,
    startedAt: new Date().toISOString(),
    orchestratorLogs: []
  };

  fs.mkdirSync(runRoot(runId), { recursive: true });
  addOrchestratorLog(`Run ${runId} started. Objective: ${activeRun.objective}`);
  addOrchestratorLog(`Artifact root: ${relativeToCwd(runRoot(runId))}`);

  createExperimentNode({
    id: `exp_${runId}_baseline`,
    parentId: null,
    agentName: "Baseline Control",
    role: "Fixed comparison benchmark",
    hypothesis: "Fixed default character-bigram benchmark used for comparison.",
    datasetId: activeRun.targetDatasetId,
    hyperparameters: {
      numLayers: 1,
      numHeads: 1,
      embedDim: 16,
      learningRate: 0.1,
      batchSize: 16,
      epochs: 3
    },
    notes: "Baseline artifact only. This control benchmark is not a generated experiment prompt."
  });

  return activeRun;
}

export function getActiveRun(): SwarmRun {
  return activeRun;
}

export function stopActiveRun(): SwarmRun {
  if (activeRun.status === "running") {
    activeRun.status = "completed";
    addOrchestratorLog("Stop requested. No new worker experiments will be scheduled.");
  }
  return activeRun;
}

export function createExperimentNode(options: {
  id: string;
  parentId: string | null;
  agentName: string;
  agentId?: string;
  executionMode?: ExecutionMode;
  createdOnManagedAgent?: boolean;
  managedAgentStatus?: ExperimentNode["managedAgentStatus"];
  managedAgentError?: string;
  role: string;
  hypothesis: string;
  datasetId: string;
  hyperparameters: Hyperparameters;
  notes?: string;
}): ExperimentNode {
  const agentId = options.agentId || `local-${options.id}`;
  const node: ExperimentNode = {
    id: options.id,
    experimentId: options.id,
    parentId: options.parentId,
    status: "queued",
    agentName: options.agentName,
    agentId,
    role: options.role,
    hypothesis: options.hypothesis,
    datasetId: options.datasetId,
    hyperparameters: options.hyperparameters,
    config: options.hyperparameters as unknown as Record<string, unknown>,
    metrics: null,
    logs: ["Queued by local orchestrator."],
    latestLog: "Queued by local orchestrator.",
    artifactManifest: {},
    notes: options.notes || "",
    createdAt: new Date().toISOString(),
    executionMode: options.executionMode || "local_fallback",
    createdOnManagedAgent: Boolean(options.createdOnManagedAgent),
    managedAgentStatus: options.managedAgentStatus || "not_requested",
    managedAgentError: options.managedAgentError
  };

  activeRun.experiments[options.id] = node;
  logInfo("createExperimentNode", { id: options.id, parentId: options.parentId }, "registered experiment");
  return node;
}

async function executeLocalFallbackExperiment(experimentId: string, datasetObj: TrainingDataset): Promise<ExperimentNode> {
  const node = activeRun.experiments[experimentId];
  if (!node) throw new Error(`Experiment ${experimentId} not found.`);

  node.executionMode = "local_fallback";
  node.createdOnManagedAgent = false;
  node.managedAgentStatus = node.managedAgentStatus === "not_requested" ? "not_requested" : "unavailable";
  node.status = "running";
  node.artifactManifest = writeArtifactInputs(node, datasetObj);
  updateNodeLog(node, "Local fallback worker started. Training code is executing on this computer.");
  addOrchestratorLog(`Experiment ${experimentId} running in Local fallback mode.`);

  const runnerPath = path.join(process.cwd(), "src", "sandbox", "runner.ts");
  const tsxBin = path.join(process.cwd(), "node_modules", ".bin", process.platform === "win32" ? "tsx.cmd" : "tsx");
  const command = fs.existsSync(tsxBin) ? tsxBin : "tsx";
  const workDir = experimentRoot(experimentId);

  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, [runnerPath], {
      cwd: workDir,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"]
    });

    const timeoutMs = Math.max(10_000, activeRun.timeBudget * 1000);
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`Local worker exceeded ${activeRun.timeBudget}s budget.`));
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      String(chunk).split(/\r?\n/).filter(Boolean).forEach((line) => updateNodeLog(node, line));
    });

    child.stderr.on("data", (chunk) => {
      String(chunk).split(/\r?\n/).filter(Boolean).forEach((line) => updateNodeLog(node, `stderr: ${line}`));
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`Local worker exited with code ${code}.`));
    });
  });

  node.status = "evaluating";
  updateNodeLog(node, "Artifacts received. Reading metrics.json.");

  const metricsPath = path.join(experimentRoot(experimentId), "metrics.json");
  const notesPath = path.join(experimentRoot(experimentId), "notes.md");
  const checkpointPath = path.join(experimentRoot(experimentId), "checkpoint.json");
  const rawMetrics = JSON.parse(fs.readFileSync(metricsPath, "utf8"));
  const metrics = finalizeMetrics(node, rawMetrics);
  fs.writeFileSync(metricsPath, JSON.stringify(metrics, null, 2));

  node.metrics = metrics;
  node.config = JSON.parse(fs.readFileSync(path.join(experimentRoot(experimentId), "config.json"), "utf8"));
  node.notes = fs.readFileSync(notesPath, "utf8");
  if (fs.existsSync(checkpointPath)) {
    node.artifactManifest.checkpointPath = relativeToCwd(checkpointPath);
  }
  node.status = "completed";
  node.completedAt = new Date().toISOString();
  updateNodeLog(node, `Training code executed. Score ${metrics.weightedScore}.`);
  updateSwarmLeaderboards();
  return node;
}

async function executeManagedThenFallback(experimentId: string, datasetObj: TrainingDataset): Promise<ExperimentNode> {
  const node = activeRun.experiments[experimentId];
  if (!node) throw new Error(`Experiment ${experimentId} not found.`);

  node.executionMode = "managed_agent";
  node.managedAgentStatus = "provisioning";
  node.artifactManifest = writeArtifactInputs(node, datasetObj);
  updateNodeLog(node, "Requesting Gemini Managed Agent sandbox.");

  try {
    const systemInstruction = `You are a TinyLM experiment worker. Execute code in the sandbox and return only artifacts specified by the contract.`;
    const provisioned = await createManagedAgent(node.agentId, node.agentName, node.role, systemInstruction);
    node.agentId = provisioned.id;
    node.createdOnManagedAgent = Boolean(provisioned.createdOnManagedAgent);
    node.managedAgentStatus = provisioned.status;
    node.managedAgentError = provisioned.errorDetails;

    if (!provisioned.createdOnManagedAgent) {
      throw new Error(provisioned.errorDetails || "Managed Agent provisioning unavailable.");
    }

    node.status = "running";
    const result = await executeManagedAgentExperiment({
      agentId: provisioned.id,
      experimentId: node.id,
      hypothesis: node.hypothesis,
      config: { ...node.hyperparameters },
      datasetText: datasetObj.sampleText,
      timeoutMs: Math.max(10_000, activeRun.timeBudget * 1000)
    });

    const dir = ensureExperimentDir(node.id);
    fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify(result.config, null, 2));
    fs.writeFileSync(path.join(dir, "metrics.json"), JSON.stringify(finalizeMetrics(node, result.metrics), null, 2));
    fs.writeFileSync(path.join(dir, "notes.md"), result.notes || "");
    fs.writeFileSync(path.join(dir, "train.log"), result.trainLog || "");
    if (result.modelCard) fs.writeFileSync(path.join(dir, "model_card.md"), result.modelCard);
    if (result.checkpoint) fs.writeFileSync(path.join(dir, "checkpoint.json"), JSON.stringify(result.checkpoint, null, 2));

    node.metrics = JSON.parse(fs.readFileSync(path.join(dir, "metrics.json"), "utf8"));
    node.notes = result.notes;
    node.latestLog = "Artifacts received from Managed Agent sandbox.";
    node.logs = (result.trainLog || node.latestLog).split(/\r?\n/).filter(Boolean).slice(-80);
    node.status = "completed";
    node.completedAt = new Date().toISOString();
    node.artifactManifest = {
      configPath: relativeToCwd(path.join(dir, "config.json")),
      metricsPath: relativeToCwd(path.join(dir, "metrics.json")),
      notesPath: relativeToCwd(path.join(dir, "notes.md")),
      trainLogPath: relativeToCwd(path.join(dir, "train.log")),
      modelCardPath: result.modelCard ? relativeToCwd(path.join(dir, "model_card.md")) : undefined,
      checkpointPath: result.checkpoint ? relativeToCwd(path.join(dir, "checkpoint.json")) : undefined
    };
    updateSwarmLeaderboards();
    return node;
  } catch (err: any) {
    node.managedAgentStatus = "unavailable";
    node.managedAgentError = err.message;
    node.error = err.message;
    updateNodeLog(node, `Managed Agent unavailable: ${err.message}`);
    addOrchestratorLog(`Experiment ${experimentId} could not use Managed Agent. Falling back locally.`);
    return executeLocalFallbackExperiment(experimentId, datasetObj);
  }
}

export async function executeExperiment(
  experimentId: string,
  datasetObj: TrainingDataset,
  requestedMode: ExecutionMode
): Promise<ExperimentNode> {
  return requestedMode === "managed_agent"
    ? executeManagedThenFallback(experimentId, datasetObj)
    : executeLocalFallbackExperiment(experimentId, datasetObj);
}

function updateSwarmLeaderboards() {
  let highestScore = -1;
  let winningId: string | null = null;

  Object.values(activeRun.experiments).forEach((exp) => {
    if (exp.status === "completed" && exp.metrics && exp.metrics.weightedScore > highestScore) {
      highestScore = exp.metrics.weightedScore;
      winningId = exp.id;
    }
  });

  const oldLeader = activeRun.bestExperimentId;
  activeRun.bestExperimentId = winningId;
  if (winningId && winningId !== oldLeader) {
    const leader = activeRun.experiments[winningId];
    addOrchestratorLog(`Current best model: ${leader.agentName} (${winningId}) score ${leader.metrics?.weightedScore}.`);
  }
}
