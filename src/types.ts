import { Hyperparameters } from "./config.js";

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

export interface ExperimentNode {
  id: string;
  experimentId: string;
  parentId: string | null;
  status: ExperimentStatus;
  agentName: string;
  agentId: string;
  role: string;
  hypothesis: string;
  datasetId: string;
  hyperparameters: Hyperparameters;
  config: Record<string, unknown>;
  metrics: ExperimentMetrics | null;
  logs: string[];
  latestLog: string;
  artifactManifest: ArtifactManifest;
  notes?: string;
  error?: string;
  createdAt: string;
  completedAt?: string;
  executionMode: ExecutionMode;
  createdOnManagedAgent: boolean;
  managedAgentStatus: "not_requested" | "provisioning" | "active" | "unavailable" | "failed";
  managedAgentError?: string;
}

export interface ManagedAgentSpec {
  id: string;
  name: string;
  role: string;
  systemInstruction: string;
  status: "not_requested" | "provisioning" | "active" | "unavailable" | "failed";
  errorDetails?: string;
  createdOnManagedAgent: boolean;
  createdOnCloud?: boolean;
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
  orchestratorLogs: string[];
  managedAgents?: ManagedAgentSpec[];
}

export interface ChartPoint {
  id: string;
  name: string;
  params: number;
  bitsPerCharacter: number;
  score: number;
  isFrontier: boolean;
}
