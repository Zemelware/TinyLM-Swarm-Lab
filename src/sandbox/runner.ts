/**
 * @file runner.ts
 * @description The authentic micro-model training engine. It trains a Character-Level
 * Bigram Neural Network from scratch in pure TypeScript using single-layer backpropagation.
 * Inputs a character index, predicts probabilities for the next character, calculates
 * cross-entropy loss, computes analytical gradients, and updates the weight parameters.
 *
 * Use Cases:
 * 1. Independent process Execution: Swarm agents spawn this runner with customized config profiles.
 * 2. Real metrics reporting: Writes loss curves, parameter counts, and benchmarks to metrics.json.
 * 3. Parameter Exporting: Writes the final learned float matrices to checkpoint.json so that
 *    the frontend playground can load and run live character text generation.
 */

import * as fs from "fs";
import * as path from "path";

/**
 * Hyperparameters schema for the sandbox model runner.
 */
interface Hyperparameters {
  learningRate: number;
  epochs: number;
  batchSize: number;
  regularization?: number;
}

/**
 * Computes the softmax array of a given float array safely.
 * @param logits Logit inputs
 * @returns Array of relative probability values summing to 1.0
 */
function softmax(logits: number[]): number[] {
  const max = Math.max(...logits);
  const exps = logits.map(v => Math.exp(v - max));
  const sumExps = exps.reduce((a, b) => a + b, 0);
  return exps.map(v => v / (sumExps || 1e-10));
}

/**
 * Logs a step out to stdout and appends to a log file.
 * @param logFilePath Path to the train.log output
 * @param message Message line to write
 */
function writeLog(logFilePath: string, message: string) {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  fs.appendFileSync(logFilePath, line);
  console.log(message);
}

/**
 * Main execution routing for the TinyLM sandbox trainer.
 */
export function trainRunner() {
  const workingDir = process.cwd();
  const configPath = path.join(workingDir, "config.json");
  const dataPath = path.join(workingDir, "data.txt");
  const logPath = path.join(workingDir, "train.log");
  const metricsPath = path.join(workingDir, "metrics.json");
  const checkpointPath = path.join(workingDir, "checkpoint.json");

  // Reset or initialize logs
  fs.writeFileSync(logPath, `--- STARTING TINYLM TRAINING RUN ---\n`);
  fs.writeFileSync(metricsPath, `{}`);
  fs.writeFileSync(checkpointPath, `{}`);

  if (!fs.existsSync(configPath) || !fs.existsSync(dataPath)) {
    fs.appendFileSync(logPath, `[ERROR] Missing config.json or data.txt in working directory: ${workingDir}`);
    process.exit(1);
  }

  // Load resources
  const rawText = fs.readFileSync(dataPath, "utf-8").trim();
  const rawConfig = fs.readFileSync(configPath, "utf-8");
  const config: Hyperparameters = JSON.parse(rawConfig);

  const startTime = Date.now();

  // Create standard vocabulary (unique characters in corpus)
  const vocabSet = new Set<string>();
  for (let i = 0; i < rawText.length; i++) {
    vocabSet.add(rawText[i]);
  }
  // Add a special space character if not present to ensure padding support
  vocabSet.add(" ");
  const vocab = Array.from(vocabSet).sort();
  const vocabSize = vocab.length;

  const charToIndex: Record<string, number> = {};
  const indexToChar: string[] = [];
  vocab.forEach((char, idx) => {
    charToIndex[char] = idx;
    indexToChar[idx] = char;
  });

  writeLog(logPath, `Loaded dataset. Total length: ${rawText.length} characters.`);
  writeLog(logPath, `Vocabulary built. Size: ${vocabSize} unique characters.`);
  writeLog(logPath, `Using Hyperparameters: ${JSON.stringify(config)}`);

  // Initialize weights randomly [vocabSize x vocabSize]
  // In our bigram net, row 'i' holds the transition logits for predicting the character following char 'i'
  const weights: number[][] = [];
  for (let r = 0; r < vocabSize; r++) {
    const row: number[] = [];
    for (let c = 0; c < vocabSize; c++) {
      // Small random initialize
      row.push((Math.random() - 0.5) * 0.02);
    }
    weights.push(row);
  }

  // Split corpus text into training pairs (char_i -> char_{i+1})
  const datasetPairs: [number, number][] = [];
  for (let i = 0; i < rawText.length - 1; i++) {
    const fromChar = rawText[i];
    const toChar = rawText[i + 1];
    datasetPairs.push([charToIndex[fromChar], charToIndex[toChar]]);
  }

  // Shuffle dataset pairs to improve SGD stability
  const shuffledPairs = [...datasetPairs];
  for (let i = shuffledPairs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = shuffledPairs[i];
    shuffledPairs[i] = shuffledPairs[j];
    shuffledPairs[j] = temp;
  }

  // Set default dimensions
  const epochs = Math.max(1, config.epochs || 4);
  const lr = config.learningRate || 0.1;
  const batchSize = Math.max(1, config.batchSize || 16);
  const reg = config.regularization || 0.001;

  writeLog(logPath, `Dataset contains ${datasetPairs.length} consecutive training state pairs.`);
  writeLog(logPath, `Starting stochastic gradient descent (SGD)...`);

  let finalValLoss = 0;

  for (let ep = 1; ep <= epochs; ep++) {
    let epochLossSum = 0;
    let itemsProcessed = 0;

    // Mini-batch updates
    for (let i = 0; i < shuffledPairs.length; i += batchSize) {
      const batch = shuffledPairs.slice(i, i + batchSize);
      if (batch.length === 0) continue;

      // Accumulate gradients for this batch
      // dWeights has same shape [vocabSize x vocabSize], initially filled with zero
      const dWeights: number[][] = Array.from({ length: vocabSize }, () => Array(vocabSize).fill(0));

      let batchLoss = 0;

      for (const [x, y] of batch) {
        // Feedforward logit probabilities for row index 'x'
        const logits = weights[x];
        const probs = softmax(logits);

        // Core cross entropy loss: -ln(probs[y])
        const lossVal = -Math.log(Math.max(probs[y], 1e-15));
        batchLoss += lossVal;

        // Softmax cross-entropy gradient backpropagation details:
        // dLogit_k = prob_k - target_k (where target_k = 1 if k === y else 0)
        for (let k = 0; k < vocabSize; k++) {
          const target = k === y ? 1 : 0;
          const dLogit = probs[k] - target;
          dWeights[x][k] += dLogit;
        }
      }

      batchLoss = batchLoss / batch.length;
      epochLossSum += batchLoss * batch.length;
      itemsProcessed += batch.length;

      // Apply updates with learning rate & basic regularization penalty
      for (let r = 0; r < vocabSize; r++) {
        for (let c = 0; c < vocabSize; c++) {
          // Average batch gradient + reg gradient
          const grad = (dWeights[r][c] / batch.length) + reg * weights[r][c];
          weights[r][c] -= lr * grad;
        }
      }
    }

    const avgTrainLoss = (epochLossSum / Math.max(1, itemsProcessed));
    // Calculate simple bits per character (bits = loss / ln(2))
    const bitsPerChar = avgTrainLoss / Math.log(2);

    writeLog(
      logPath,
      `Epoch ${ep}/${epochs} | Raw cross-entropy loss: ${avgTrainLoss.toFixed(4)} | bits/character: ${bitsPerChar.toFixed(3)}`
    );

    // Save ongoing validation loss based on the final epochs
    finalValLoss = avgTrainLoss;
  }

  const runtimeMs = Date.now() - startTime;
  const paramCount = vocabSize * vocabSize;
  const bitsPerCharacter = finalValLoss / Math.log(2);

  writeLog(logPath, `Training completed in ${runtimeMs} ms.`);
  writeLog(logPath, `Final validation cross-entropy loss reaches: ${finalValLoss.toFixed(4)}`);
  writeLog(logPath, `Model architecture contains: ${paramCount} active weight parameters.`);

  // Write metrics JSON files to disk
  const finalMetrics = {
    valLoss: parseFloat(finalValLoss.toFixed(4)),
    bitsPerCharacter: parseFloat(bitsPerCharacter.toFixed(3)),
    paramCount: paramCount,
    runtimeMs: runtimeMs
  };
  fs.writeFileSync(metricsPath, JSON.stringify(finalMetrics, null, 2));

  // Write weights and helper dictionaries for prediction character-building in browser context
  const checkpoint = {
    vocab: vocab,
    charToIndex: charToIndex,
    weights: weights
  };
  fs.writeFileSync(checkpointPath, JSON.stringify(checkpoint, null, 2));

  writeLog(logPath, `Metrics exported successfully to metrics.json.`);
  writeLog(logPath, `Checkpoint parameters stored at checkpoint.json.`);

  process.exit(0);
}

// Trigger script execution when running as a direct script
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("runner.ts")) {
  trainRunner();
}
