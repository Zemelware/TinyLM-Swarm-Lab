/**
 * @file types.ts
 * @description Shared UI Interface structures and contract layouts for client-side rendering.
 *
 * Use Cases:
 * 1. Restructure API responses inside the React view layer securely.
 * 2. Model the visualization elements for charts, SVGs, and tree nodes.
 */

import { Hyperparameters } from "./config.js";

export interface ExperimentNode {
  id: string;
  parentId: string | null;
  status: "queued" | "ready" | "training" | "completed" | "failed";
  agentName: string;
  agentId?: string;
  role: string;
  hypothesis: string;
  datasetId: string;
  hyperparameters: Hyperparameters;
  metrics: {
    valLoss: number;
    bitsPerCharacter: number;
    paramCount: number;
    runtimeMs: number;
    weightedScore: number;
  } | null;
  logs: string[];
  notes: string;
  createdAt: string;
  completedAt?: string;
}

export interface ManagedAgentSpec {
  id: string;
  name: string;
  role: string;
  systemInstruction: string;
  status: "provisioning" | "active" | "fallback_active" | "failed";
  errorDetails?: string;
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
