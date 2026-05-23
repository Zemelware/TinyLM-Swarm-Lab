/**
 * @file managed_agents.ts
 * @description This module handles the registration, invocation, and lifecycle management
 * of dynamic, server-side Google GenAI Managed Agents. It leverages the @google/genai SDK
 * to provision specialists (e.g., Dr. Float-Architect, Astra-Regularizer Bot) with custom
 * system instructions, and executes multi-turn or context-bound interactions using the interactions API.
 *
 * Managed agents act as distinct AI personas. When initialized:
 * 1. They are registered via `ai.agents.create` with an explicit ID, description, and system identity.
 * 2. They are invoked using `ai.interactions.create` or fallback model generation.
 * 3. If the environment credentials (API key) restrict enterprise features, the client gracefully
 *    intercepts, logging a trace info line, and falls back to a custom model prompt containing the system identity.
 *
 * Use Cases:
 * 1. Provisioning a fleet of 2 to 8 distinct scientific expert agents with isolated instructions of the ML problem.
 * 2. Invoking specialized researcher reasoning to generate evolved parameters from a parent experiment node.
 * 3. Simulating/mocking cloud agents with absolute fidelity on localized setups when credentials are restricted.
 */

import { GoogleGenAI } from "@google/genai";
import { CENTRAL_CONFIG } from "../config.js";

// In-memory registry storing configured Managed Agent entities
const managedAgentsRegistry: Map<string, ManagedAgentSpec> = new Map();

/**
 * Metadata specification for managed agents in the lab.
 */
export interface ManagedAgentSpec {
  id: string;
  name: string;
  role: string;
  systemInstruction: string;
  status: "provisioning" | "active" | "fallback_active" | "failed";
  errorDetails?: string;
  createdOnCloud?: boolean;
}

// Global helper to build GoogleGenAI client consistently
let aiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    aiClient = new GoogleGenAI({
      apiKey: key || "placeholder-key",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return aiClient;
}

/**
 * Standard info logging wrapper to adhere to additional instructions.
 * @param functionName Calling function name
 * @param params Logged inputs and settings
 * @param message Human readable descriptive details
 */
function logInfo(functionName: string, params: Record<string, any>, message: string) {
  console.log(`[INFO] [${new Date().toISOString()}] Function "${functionName}" invoked with params: ${JSON.stringify(params)}. Details: ${message}`);
}

/**
 * Dedicated GenAI telemetry logger to trace prompt and outputs.
 * @param method Endpoint/SDK method used
 * @param agentOrModel Name of target agent or model
 * @param prompt Prompt payload sent to server
 * @param config Associated configuration parameters
 * @param output Response generated, stripped of block weights/binary
 */
function logGenAiCall(method: string, agentOrModel: string, prompt: string, config: any, output: string) {
  console.log(`[INFO_GENAI] [${new Date().toISOString()}] Called GenAI via: ${method}`);
  console.log(`[INFO_GENAI] Agent/Model: ${agentOrModel}`);
  console.log(`[INFO_GENAI] Prompt: "${prompt.slice(0, 200)}..."`);
  console.log(`[INFO_GENAI] Config: ${JSON.stringify(config)}`);
  console.log(`[INFO_GENAI] Response: "${output.slice(0, 250)}..."`);
}

/**
 * Registers and spins up a managed agent on Google GenAI service, gracefully falling back if unavailable.
 * @param id Unique identifier string for the agent resource
 * @param name Professional human-friendly advisor name
 * @param role Scientific focus target
 * @param systemInstruction Instruction guidelines driving this specialized researcher
 * @returns Provisioned agent spec record
 */
export async function createManagedAgent(
  id: string,
  name: string,
  role: string,
  systemInstruction: string
): Promise<ManagedAgentSpec> {
  const cleanId = id.toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 60);
  const params = { id: cleanId, name, role, systemInstructionLength: systemInstruction.length };
  logInfo("createManagedAgent", params, "Commencing provision of specialized researcher");

  const spec: ManagedAgentSpec = {
    id: cleanId,
    name,
    role,
    systemInstruction,
    status: "provisioning"
  };

  const ai = getAiClient();
  try {
    const key = process.env.GEMINI_API_KEY;
    if (!key || key.includes("MY_GEMINI_API_KEY")) {
      throw new Error("Local environment has placeholder or empty API Key.");
    }

    // Attempt actual Google GenAI Managed Agents SDK provisioning
    const response = await (ai as any).agents.create({
      id: cleanId,
      description: `TinyLM Swarm Researcher specialize in: ${role}`,
      system_instruction: systemInstruction
    });

    spec.status = "active";
    spec.createdOnCloud = true;
    logGenAiCall("ai.agents.create", cleanId, JSON.stringify(params), {}, JSON.stringify(response));
    logInfo("createManagedAgent_success", { id: cleanId }, "Managed agent resources generated on Vertex service endpoint");
  } catch (err: any) {
    spec.status = "fallback_active";
    spec.createdOnCloud = false;
    spec.errorDetails = err.message;
    logInfo("createManagedAgent_fallback", { id: cleanId }, `Managed Agents API unavailable. Activating locally-simulated agent layer. Cause: ${err.message}`);
  }

  managedAgentsRegistry.set(cleanId, spec);
  return spec;
}

/**
 * Queries an active or fallback-local managed agent using the interactions API.
 * @param agentId Unique identifier string for the target agent resource
 * @param userInput Task instruction or question to feed the agent
 * @returns Resulting response text
 */
export async function askManagedAgent(agentId: string, userInput: string): Promise<string> {
  logInfo("askManagedAgent", { agentId, inputLength: userInput.length }, "Forwarding input text to target researcher agent");
  const agent = managedAgentsRegistry.get(agentId);
  const ai = getAiClient();

  if (!agent) {
    logInfo("askManagedAgent_notfound", { agentId }, "Target agent not initialized. Resorting to standard model generation.");
    // Fallback to default direct model prompt
    const prompt = `System Instructions: You are a specialist assistant.\nUserInput: ${userInput}`;
    const response = await ai.models.generateContent({
      model: CENTRAL_CONFIG.models.orchestratorModel,
      contents: prompt
    });
    const outputText = response.text || "No output returned.";
    logGenAiCall("ai.models.generateContent", CENTRAL_CONFIG.models.orchestratorModel, prompt, {}, outputText);
    return outputText;
  }

  // If the agent is verified active on cloud, invoke it using interactions API
  if (agent.createdOnCloud && agent.status === "active") {
    try {
      const response = await (ai as any).interactions.create({
        agent: agentId,
        input: userInput
      });

      const outputText = response.text || JSON.stringify(response);
      logGenAiCall("ai.interactions.create", agentId, userInput, {}, outputText);
      return outputText;
    } catch (err: any) {
      logInfo("askManagedAgent_cloud_failed", { agentId }, `Cloud interaction failed: ${err.message}. Cascading into local agent generator fallback.`);
      agent.status = "fallback_active";
    }
  }

  // Fallback locally-simulated agent prompt containing original system instructions
  const promptWithInstructions = `[SYSTEM IDENTITY: ${agent.name} | Role: ${agent.role}]\nFocus Area / Instructions:\n"${agent.systemInstruction}"\n\nTask Message:\n${userInput}`;
  try {
    const response = await ai.models.generateContent({
      model: CENTRAL_CONFIG.models.orchestratorModel,
      contents: promptWithInstructions
    });
    const outputText = response.text || "No response.";
    logGenAiCall("ai.models.generateContent", `${CENTRAL_CONFIG.models.orchestratorModel} (Local Managed Agent Fallback)`, promptWithInstructions, {}, outputText);
    return outputText;
  } catch (err: any) {
    logInfo("askManagedAgent_double_failed", { agentId }, `Fallback query crashed: ${err.message}`);
    return `[Agent Error] ${agent.name} was unable to process this request.`;
  }
}

/**
 * Provisions a complete fleet of researchers corresponding to the user-supplied constraints.
 * @param specialists Array of proposed specialist templates
 * @returns Array of registered managed agent credentials
 */
export async function initializeSpecialistFleet(specialists: any[]): Promise<ManagedAgentSpec[]> {
  logInfo("initializeSpecialistFleet", { count: specialists.length }, "Provisioning complete fleet of ML researchers");
  const fleet: ManagedAgentSpec[] = [];

  for (const item of specialists) {
    const cleanId = `agent-${item.name.toLowerCase().replace(/[^a-z0-9]/g, "-")}-${Date.now().toString().slice(-4)}`;
    
    const specInstruction = `You are the specialist agent ${item.name} playing the scientific role of ${item.role}.
Your current thesis / research hypothesis is:
"${item.hypothesis}"

Your mission is to analyze results, review character bigram loss logs, and advise on modifications to parameters.
Keep all hyperparameter recommendations within these boundaries:
Layers: 1 to 4
Heads: 1 to 8
EmbedDim: 8 to 64
LearningRate: 0.001 to 0.5
BatchSize: 8 to 64
Epochs: 2 to 6

${item.notes || ""}`;

    const spec = await createManagedAgent(cleanId, item.name, item.role, specInstruction);
    fleet.push(spec);
  }

  return fleet;
}

/**
 * Returns all currently registered managed agents' state vectors for tracing or debugging UI telemetry.
 * @returns Array of existing ManagedAgentSpecs
 */
export function getRegisteredAgents(): ManagedAgentSpec[] {
  logInfo("getRegisteredAgents", {}, "Extracting managed agents dictionary");
  return Array.from(managedAgentsRegistry.values());
}

/**
 * Clears the registry of managed agents.
 */
export function clearAgentsRegistry(): void {
  logInfo("clearAgentsRegistry", {}, "Wiping registered agents list");
  managedAgentsRegistry.clear();
}

/**
 * Simple self-test runner to satisfy Additional User Instruction #7 (ways to test scripts without altering data).
 * Invoked by executing this script directly.
 */
export async function runModuleDiagnostics(): Promise<void> {
  console.log("=== STARTING MANAGED_AGENTS MODULE DIAGNOSTICS ===");
  const testAgent = await createManagedAgent(
    "diagnostic-tester",
    "Dr. Integrity-Checker",
    "Functional Debugging",
    "Formulate responsive test indicators with extreme clarity"
  );
  
  console.log("Diagnostic Provision Outcomes:", JSON.stringify(testAgent));
  const response = await askManagedAgent("diagnostic-tester", "Describe the value of test routines");
  console.log("Diagnostic Invocation Output snippet:", response.slice(0, 150));
  console.log("=== DIAGNOSTICS COMPLETE ===");
}

// Automatically execute diagnostic if run under command line shell directly
if (process.argv[1] && import.meta.url.endsWith(process.argv[1])) {
  runModuleDiagnostics().catch(console.error);
}
