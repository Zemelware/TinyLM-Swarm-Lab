/**
 * @file config.ts
 * @description Centralized configuration repository for TinyLM Swarm Lab.
 * This file holds all configurable attributes including Gemini model names,
 * hyperparameters, training datasets, scoring equations, and environment parameters.
 *
 * Use Cases:
 * 1. Read the correct Gemini model names for backend API orchestration.
 * 2. Configure scoring weights for the tiny-model experiments.
 * 3. Retrieve baseline datasets or training presets for the simulation engine.
 *
 * All parameters are configured using typed constants to enforce safety across
 * client and server modules.
 */

export interface Hyperparameters {
  numLayers: number;
  numHeads: number;
  embedDim: number;
  learningRate: number;
  batchSize: number;
  epochs: number;
}

export interface TrainingDataset {
  id: string;
  name: string;
  description: string;
  sampleText: string;
}

export const CENTRAL_CONFIG = {
  // Gemini AI model selection targets
  models: {
    orchestratorModel: "gemini-3.5-flash", // Used for creative orchestrator reasoning and hypothesis generation
    paidOrchestratorModel: "gemini-3.1-pro-preview" // Reserved for advanced structures, unused by default
  },

  // Scoring function scaling constants: score = accuracy - (sizeWeight * log(params)) - (timeWeight * runtime)
  scoring: {
    sizePenaltyWeight: 0.05,
    runtimePenaltyWeight: 0.02
  },

  // Default budgets and target constraints
  constraints: {
    defaultParamBudget: 10000000, // 10 Million parameter ceiling
    defaultTimeBudget: 180, // 3 minutes in seconds
  },

  // Datasets loaded at build time
  datasets: [
    {
      id: "tinystories_reasoning",
      name: "TinyStories Reasoning",
      description: "A synthesized English story corpus containing rich logical chains and child-friendly reasoning problems.",
      sampleText: "Once upon a time, there was a tiny robot named Rust. Rust had a red wire and a blue wire. If Rust connected the blue wire, his lamp turned on. If Rust connected the red wire, his lamp turned off. One day, Rust wanted to read a book of bedtime tales, so he looked at his wires. Rust reasoned that he needed light. Therefore, Rust connected the blue wire. The light sparkled brightly, and Rust laughed happily as he read his fairytale before shutting down safely."
    },
    {
      id: "tinysubset_math",
      name: "TinyMath Storybooks",
      description: "Grade 1 logic word problems embedded inside character narrative descriptions.",
      sampleText: "Lily has three shiny green apples. Ben gives Lily four more round red apples. How many apples does Lily hold now? Lily counts: one, two, three apples. Then Ben adds four more: four, five, six, seven apples. Seven apples are left in Lily's small wooden basket. Ben smiles and asks to share."
    },
    {
      id: "shakespeare_sonnets",
      name: "Tiny Shakespeare",
      description: "A subset of classic Shakespearian verses for checking rich vocabulary, rhythm, and sequence learning.",
      sampleText: "Shall I compare thee to a summer's day? Thou art more lovely and more temperate: Rough winds do shake the darling buds of May, And summer's lease hath all too short a date: Sometime too hot the eye of heaven shines, And often is his gold complexion dimm'd; And every fair from fair sometime declines."
    }
  ] as TrainingDataset[],

  // Preset mock behaviors or configurations for demo fallback
  simulation: {
    simulatedTrainingDelayMs: 2000, // How fast the Simulated Sandbox runs training steps
    simulatedMaxAgentsCount: 6
  }
};

/**
 * Returns a specific dataset by its unique ID.
 * @param id Unique dataset identifier
 * @returns The associated TrainingDataset template object or the baseline default.
 * @logged Functions are logged server-side when invoked.
 */
export function getDatasetById(id: string): TrainingDataset {
  console.log(`[INFO] Call to getDatasetById with parameter matches: id="${id}"`);
  const match = CENTRAL_CONFIG.datasets.find(d => d.id === id);
  if (!match) {
    console.log(`[INFO] No match for id "${id}". Returning fallback default dataset.`);
    return CENTRAL_CONFIG.datasets[0];
  }
  return match;
}

/**
 * Calculates a unified weighted score combining performance accuracy and compact sizes.
 * Formula: score = (100 - valLoss * 20) - (sizeWeight * log10(params)) - (timeWeight * runtimeSeconds)
 * @param valLoss Validation character-level loss
 * @param params Model parameter count
 * @param runtimeSeconds Real training execution time
 * @returns Calculated weighted score from 0 to 100
 */
export function calculateWeightedScore(valLoss: number, params: number, runtimeSeconds: number): number {
  console.log(`[INFO] Call to calculateWeightedScore with: valLoss=${valLoss}, params=${params}, runtimeSeconds=${runtimeSeconds}`);
  const accuracyScore = Math.max(0, 100 - (valLoss * 20));
  const paramPenalty = CENTRAL_CONFIG.scoring.sizePenaltyWeight * Math.log10(Math.max(1, params));
  const runtimePenalty = CENTRAL_CONFIG.scoring.runtimePenaltyWeight * runtimeSeconds;
  const rawScore = accuracyScore - paramPenalty - runtimePenalty;
  return parseFloat(Math.max(0, Math.min(100, rawScore)).toFixed(2));
}
