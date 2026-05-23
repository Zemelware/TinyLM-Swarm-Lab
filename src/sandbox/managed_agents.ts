import { GoogleGenAI } from "@google/genai";

const ANTIGRAVITY_AGENT_ID = "antigravity-preview-05-2026";

export type ManagedAgentStatus = "not_requested" | "provisioning" | "active" | "unavailable" | "failed";

export interface ManagedAgentSpec {
  id: string;
  name: string;
  role: string;
  systemInstruction: string;
  status: ManagedAgentStatus;
  errorDetails?: string;
  createdOnManagedAgent: boolean;
  createdOnCloud?: boolean;
}

interface ManagedExperimentRequest {
  agentId: string;
  experimentId: string;
  hypothesis: string;
  config: Record<string, unknown>;
  datasetText: string;
  timeoutMs: number;
}

interface ManagedExperimentResult {
  config: Record<string, unknown>;
  metrics: {
    valLoss: number;
    bitsPerCharacter?: number;
    paramCount: number;
    runtimeMs: number;
  };
  notes: string;
  trainLog: string;
  modelCard?: string;
  checkpoint?: {
    vocab: string[];
    charToIndex: Record<string, number>;
    weights: number[][];
  };
}

const managedAgentsRegistry: Map<string, ManagedAgentSpec> = new Map();
let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY
    });
  }
  return aiClient;
}

function cleanAgentId(id: string): string {
  return id.toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 60);
}

function hasUsableGeminiKey(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && !key.includes("MY_GEMINI_API_KEY") && key.trim().length > 20);
}

function extractJsonObject(text: string): any {
  const fenced = text.match(/```json\s*([\s\S]*?)\s*```/i);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Managed Agent response did not include a JSON artifact bundle.");
  }
  return JSON.parse(body.slice(start, end + 1));
}

function buildRemoteExperimentScript(request: ManagedExperimentRequest): string {
  const datasetJson = JSON.stringify(request.datasetText);
  const configJson = JSON.stringify(request.config);
  const shortHypothesis = request.hypothesis.length > 220
    ? `${request.hypothesis.slice(0, 217)}...`
    : request.hypothesis;
  const hypothesisJson = JSON.stringify(shortHypothesis);
  const experimentIdJson = JSON.stringify(request.experimentId);

  return `import json
import math
import random
import time

experiment_id = ${experimentIdJson}
hypothesis = ${hypothesisJson}
config = ${configJson}
raw_text = ${datasetJson}

start = time.time()
random.seed(1009)
raw_text = (raw_text or "").strip()
if len(raw_text) < 2:
    raise ValueError("dataset must contain at least two characters")

vocab = sorted(set(raw_text) | {" "})
char_to_index = {ch: i for i, ch in enumerate(vocab)}
vocab_size = len(vocab)
pairs = [(char_to_index[raw_text[i]], char_to_index[raw_text[i + 1]]) for i in range(len(raw_text) - 1)]
random.shuffle(pairs)
split_at = max(1, int(len(pairs) * 0.8))
train_pairs = pairs[:split_at] or pairs
val_pairs = pairs[split_at:] or train_pairs

epochs = max(1, int(config.get("epochs", 4)))
learning_rate = float(config.get("learningRate", 0.08))
batch_size = max(1, int(config.get("batchSize", 16)))
regularization = float(config.get("regularization", 0.001))

weights = [[(random.random() - 0.5) * 0.02 for _ in range(vocab_size)] for _ in range(vocab_size)]
logs = [
    f"Managed Agent sandbox started experiment {experiment_id}.",
    f"Loaded {len(raw_text)} characters and {len(pairs)} bigram training pairs.",
    f"Vocabulary size {vocab_size}; epochs={epochs}; batchSize={batch_size}; learningRate={learning_rate}."
]

def softmax(logits):
    max_logit = max(logits)
    exps = [math.exp(value - max_logit) for value in logits]
    total = sum(exps) or 1e-12
    return [value / total for value in exps]

def eval_loss(eval_pairs):
    total = 0.0
    for x_idx, y_idx in eval_pairs:
        probs = softmax(weights[x_idx])
        total += -math.log(max(probs[y_idx], 1e-15))
    return total / max(1, len(eval_pairs))

for epoch in range(1, epochs + 1):
    random.shuffle(train_pairs)
    for batch_start in range(0, len(train_pairs), batch_size):
        batch = train_pairs[batch_start:batch_start + batch_size]
        gradients = [[0.0 for _ in range(vocab_size)] for _ in range(vocab_size)]
        for x_idx, y_idx in batch:
            probs = softmax(weights[x_idx])
            for out_idx in range(vocab_size):
                target = 1.0 if out_idx == y_idx else 0.0
                gradients[x_idx][out_idx] += probs[out_idx] - target
        scale = 1.0 / max(1, len(batch))
        for row_idx in range(vocab_size):
            for col_idx in range(vocab_size):
                grad = gradients[row_idx][col_idx] * scale + regularization * weights[row_idx][col_idx]
                weights[row_idx][col_idx] -= learning_rate * grad
    validation_loss = eval_loss(val_pairs)
    logs.append(f"Epoch {epoch}/{epochs} validation loss {validation_loss:.4f}; bits/char {validation_loss / math.log(2):.3f}.")

final_val_loss = eval_loss(val_pairs)
runtime_ms = max(1, int((time.time() - start) * 1000))
metrics = {
    "valLoss": round(final_val_loss, 4),
    "bitsPerCharacter": round(final_val_loss / math.log(2), 3),
    "paramCount": vocab_size * vocab_size,
    "runtimeMs": runtime_ms
}
artifact_config = dict(config)
artifact_config.update({
    "experimentId": experiment_id,
    "hypothesis": hypothesis,
    "modelType": "remote_char_bigram",
    "vocabSize": vocab_size
})
notes = "\\n".join([
    f"# {experiment_id}",
    "",
    f"Hypothesis: {hypothesis}",
    "",
    "The Gemini Managed Agent executed a deterministic CPU char-bigram training program in its remote sandbox.",
    f"Final validation loss: {metrics['valLoss']}; bits per character: {metrics['bitsPerCharacter']}."
])
model_card = "\\n".join([
    f"# TinyLM Managed Agent Result: {experiment_id}",
    "",
    f"- Hypothesis: {hypothesis}",
    f"- Parameters: {metrics['paramCount']}",
    f"- Runtime: {metrics['runtimeMs']} ms",
    f"- Validation loss: {metrics['valLoss']}"
])
rounded_weights = [[round(value, 6) for value in row] for row in weights]
checkpoint = {
    "vocab": vocab,
    "charToIndex": char_to_index,
    "weights": rounded_weights
}
logs.append("Training code executed; artifact bundle emitted from remote sandbox.")
print(json.dumps({
    "config": artifact_config,
    "metrics": metrics,
    "notes": notes,
    "trainLog": "\\n".join(logs),
    "modelCard": model_card,
    "checkpoint": checkpoint
}, separators=(",", ":")))
`;
}

function logInfo(functionName: string, params: Record<string, unknown>, message: string) {
  console.log(`[INFO] [${new Date().toISOString()}] ${functionName} ${JSON.stringify(params)} ${message}`);
}

export async function createManagedAgent(
  id: string,
  name: string,
  role: string,
  systemInstruction: string
): Promise<ManagedAgentSpec> {
  const cleanId = cleanAgentId(id);
  const existing = managedAgentsRegistry.get(cleanId);
  if (existing?.createdOnManagedAgent && existing.status === "active") {
    return existing;
  }

  const spec: ManagedAgentSpec = {
    id: cleanId,
    name,
    role,
    systemInstruction,
    status: "provisioning",
    createdOnManagedAgent: false,
    createdOnCloud: false
  };

  if (!hasUsableGeminiKey()) {
    spec.status = "unavailable";
    spec.errorDetails = "GEMINI_API_KEY is not configured. Using local fallback workers.";
    managedAgentsRegistry.set(cleanId, spec);
    return spec;
  }

  try {
    const ai = getAiClient();
    await (ai as any).agents.create({
      id: cleanId,
      base_agent: ANTIGRAVITY_AGENT_ID,
      system_instruction: systemInstruction,
      tools: [{ type: "code_execution" }],
      base_environment: {
        type: "remote",
        sources: [
          {
            type: "inline",
            target: ".agents/AGENTS.md",
            content: "You execute TinyLM experiments. Run code in the sandbox, write config.json, metrics.json, notes.md, train.log, and return an artifact bundle."
          }
        ]
      }
    });

    spec.status = "active";
    spec.createdOnManagedAgent = true;
    spec.createdOnCloud = true;
    logInfo("createManagedAgent", { id: cleanId }, "created Gemini Managed Agent");
  } catch (err: any) {
    spec.status = "unavailable";
    spec.errorDetails = err?.message || String(err);
    logInfo("createManagedAgent", { id: cleanId }, `Managed Agent unavailable: ${spec.errorDetails}`);
  }

  managedAgentsRegistry.set(cleanId, spec);
  return spec;
}

export async function executeManagedAgentExperiment(request: ManagedExperimentRequest): Promise<ManagedExperimentResult> {
  const ai = getAiClient();
  const abortController = new AbortController();
  const script = buildRemoteExperimentScript(request);
  const input = `Run this exact Python program with code execution. Return only stdout in a json code block. Do not explain.

\`\`\`python
${script}
\`\`\``;

  let response: any;
  let timeout: NodeJS.Timeout | undefined;
  try {
    const interactionPromise = (ai as any).interactions.create({
      agent: request.agentId,
      input,
      environment: "remote"
    }, {
      timeout: request.timeoutMs,
      maxRetries: 0,
      signal: abortController.signal
    });

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        abortController.abort();
        reject(new Error(`Managed Agent interaction exceeded ${request.timeoutMs}ms before returning artifacts.`));
      }, request.timeoutMs);
    });

    response = await Promise.race([interactionPromise, timeoutPromise]);
  } catch (err: any) {
    if (abortController.signal.aborted) {
      throw new Error(`Managed Agent interaction exceeded ${request.timeoutMs}ms before returning artifacts.`);
    }
    throw err;
  } finally {
    if (timeout) clearTimeout(timeout);
  }

  const text = response.output_text || response.text || JSON.stringify(response);
  const parsed = extractJsonObject(text);

  if (!parsed.metrics || typeof parsed.metrics.valLoss !== "number") {
    throw new Error("Managed Agent artifact bundle did not include numeric metrics.");
  }

  return {
    config: parsed.config || request.config,
    metrics: parsed.metrics,
    notes: String(parsed.notes || ""),
    trainLog: String(parsed.trainLog || ""),
    modelCard: parsed.modelCard ? String(parsed.modelCard) : undefined,
    checkpoint: parsed.checkpoint
  };
}

export async function initializeSpecialistFleet(specialists: any[]): Promise<ManagedAgentSpec[]> {
  const fleet: ManagedAgentSpec[] = [];
  for (const item of specialists) {
    const cleanId = `agent-${item.name.toLowerCase().replace(/[^a-z0-9]/g, "-")}-${Date.now().toString().slice(-4)}`;
    const systemInstruction = `You are ${item.name}, a TinyLM experiment worker focused on ${item.role}. Your hypothesis is: ${item.hypothesis}`;
    const spec = await createManagedAgent(cleanId, item.name, item.role, systemInstruction);
    fleet.push(spec);
  }
  return fleet;
}

export function getRegisteredAgents(): ManagedAgentSpec[] {
  return Array.from(managedAgentsRegistry.values());
}

export function clearAgentsRegistry(): void {
  managedAgentsRegistry.clear();
}
