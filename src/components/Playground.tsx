/**
 * @file Playground.tsx
 * @description Interactive evaluation workspace where users can test any completed TinyLM recipe
 * with custom character prompts and seed words. It queries the server proxy `/api/swarm/test_eval`
 * to calculate character probabilities, then streams the predictions onto the board.
 *
 * Use Cases:
 * 1. Quantitative testing: Enter seed texts to check if the character-level model can complete legible words.
 * 2. Multi-model comparisons: Swap between completed agent models to verify performance improvements.
 */

import React, { useState, useEffect } from "react";
import { Play, Sparkles, Sliders, Cpu, Copy, Check, CornerDownLeft } from "lucide-react";
import { ExperimentNode } from "../types.js";

interface PlaygroundProps {
  completedExperiments: ExperimentNode[];
  initialSelectedId: string | null;
}

export const Playground: React.FC<PlaygroundProps> = ({
  completedExperiments,
  initialSelectedId,
}) => {
  const playableExperiments = completedExperiments.filter((experiment) => Boolean(experiment.artifactManifest?.checkpointPath));
  const [selectedId, setSelectedId] = useState<string>("");
  const [promptText, setPromptText] = useState<string>("Once");
  const [length, setLength] = useState<number>(100);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [outputText, setOutputText] = useState<string>("");
  const [outputTone, setOutputTone] = useState<"default" | "error" | "notice">("default");
  const [copied, setCopied] = useState<boolean>(false);

  // Sync selectedId with the active layout selection
  useEffect(() => {
    if (initialSelectedId && playableExperiments.some((experiment) => experiment.id === initialSelectedId)) {
      setSelectedId(initialSelectedId);
    } else if (playableExperiments.length > 0 && !playableExperiments.some((experiment) => experiment.id === selectedId)) {
      setSelectedId(playableExperiments[0].id);
    } else if (playableExperiments.length === 0) {
      setSelectedId("");
    }
  }, [initialSelectedId, playableExperiments, selectedId]);

  console.log(`[INFO] Rendering Model Playground. Active Selection: ${selectedId}`);

  /**
   * Action handler to query the Express model prediction evaluator.
   */
  const handleGenerate = async () => {
    if (!selectedId) return;

    setIsGenerating(true);
    setOutputText("");
    setOutputTone("default");

    console.log(`[INFO] Triggering playground evaluation on model: ${selectedId}`);

    try {
      const response = await fetch("/api/swarm/test_eval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          experimentId: selectedId,
          promptText,
          length
        })
      });

      const data = await response.json();
      if (!response.ok) {
        const error = new Error(data.error || "Evaluation endpoint failed") as Error & { code?: string };
        error.code = data.code;
        throw error;
      }

      const output = data.generatedText || "";

      // Typewriter streaming effect
      let charIdx = 0;
      const interval = setInterval(() => {
        if (charIdx < output.length) {
          setOutputText((prev) => prev + output[charIdx]);
          charIdx++;
        } else {
          clearInterval(interval);
          setIsGenerating(false);
        }
      }, 15); // Print character every 15ms

    } catch (err: any) {
      console.error(`[ERROR] Generation failed: ${err.message}`);
      setOutputTone(err.code === "CHECKPOINT_UNAVAILABLE" ? "notice" : "error");
      setOutputText(
        err.code === "CHECKPOINT_UNAVAILABLE"
          ? `Checkpoint unavailable for this result.\n${err.message}`
          : `Inference failed while reading the selected checkpoint.\n${err.message}`
      );
      setIsGenerating(false);
    }
  };

  /**
   * Copy prediction results to clipboard
   */
  const handleCopy = () => {
    navigator.clipboard.writeText(outputText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="bg-white rounded-xl border border-zinc-200 shadow-sm p-4 space-y-4">
      {/* Title */}
      <div>
        <h3 className="text-sm font-semibold text-zinc-900 tracking-tight flex items-center gap-2">
          <Sparkles size={16} className="text-amber-500" />
          Model Playbench
        </h3>
        <p className="text-[11px] text-zinc-500">
          Test a completed checkpoint with a prompt.
        </p>
      </div>

      {completedExperiments.length === 0 ? (
        <div className="bg-zinc-50 border border-zinc-200 border-dashed rounded-lg py-10 px-4 text-center text-zinc-400 select-none">
          <Cpu size={24} className="mx-auto mb-2 text-zinc-300" />
          <span className="text-[11px] block">No completed checkpoints yet.</span>
        </div>
      ) : playableExperiments.length === 0 ? (
        <div className="bg-zinc-50 border border-zinc-200 border-dashed rounded-lg py-10 px-4 text-center text-zinc-500 select-none">
          <Cpu size={24} className="mx-auto mb-2 text-zinc-300" />
          <span className="text-[11px] block">Completed experiments exist, but none produced checkpoint.json artifacts that can be sampled here.</span>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Model Select */}
            <div className="flex flex-col space-y-1">
              <label className="text-[9px] uppercase tracking-wide font-semibold text-zinc-400 block select-none">
                Target model
              </label>
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-800 font-medium focus:outline-none focus:ring-1 focus:ring-zinc-950"
              >
                {playableExperiments.map((exp) => (
                  <option key={exp.id} value={exp.id}>
                    {exp.id.includes("baseline") ? "Baseline bigram" : `${exp.agentName} (Scr: ${exp.metrics?.weightedScore})`}
                  </option>
                ))}
              </select>
            </div>

            {/* Prompt token */}
            <div className="flex flex-col space-y-1">
              <label className="text-[9px] uppercase tracking-wide font-semibold text-zinc-400 block select-none">
                Prompt
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  placeholder="e.g. Once, Lily, Ben"
                  disabled={isGenerating}
                  className="w-full bg-white border border-zinc-200 rounded-lg pl-2.5 pr-8 py-1.5 text-xs text-zinc-800 placeholder-zinc-350 focus:outline-none focus:ring-1 focus:ring-zinc-950 disabled:bg-zinc-50 disabled:cursor-not-allowed"
                />
                <CornerDownLeft size={12} className="absolute right-2.5 top-2.5 text-zinc-400 select-none" />
              </div>
            </div>

            {/* Length parameter slider */}
            <div className="flex flex-col space-y-1">
              <div className="flex items-center justify-between text-[9px] uppercase tracking-wide font-semibold text-zinc-400 block select-none">
                <span>Output tokens</span>
                <span className="font-mono">{length} tokens</span>
              </div>
              <div className="flex items-center gap-2.5 pt-1.5">
                <Sliders size={12} className="text-zinc-400 shrink-0 select-none" />
                <input
                  type="range"
                  min="20"
                  max="200"
                  step="10"
                  value={length}
                  onChange={(e) => setLength(Number(e.target.value))}
                  disabled={isGenerating}
                  className="w-full accent-zinc-950 h-1 rounded-lg cursor-pointer bg-zinc-200"
                />
              </div>
            </div>
          </div>

          {/* Predict Action Trigger */}
          <button
            onClick={handleGenerate}
            disabled={isGenerating || !selectedId}
            className="w-full bg-zinc-950 hover:bg-zinc-900 border border-zinc-805 text-white py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:bg-zinc-200 disabled:border-zinc-200 disabled:cursor-not-allowed"
          >
            {isGenerating ? (
              <>
                <Cpu size={14} className="animate-spin text-zinc-400" />
                <span>Running inference</span>
              </>
            ) : (
              <>
                <Play size={12} className="fill-white" />
                <span>Run inference</span>
              </>
            )}
          </button>

          {/* Output Display panel */}
          <div className="space-y-1">
            <span className="text-[9px] uppercase tracking-wide font-semibold text-zinc-400 block select-none">
              Output
            </span>

            <div className="relative bg-zinc-950 border border-zinc-900 rounded-lg p-3 min-h-[110px] flex flex-col justify-between">
              {/* Output log */}
              <div className={`font-mono text-xs leading-relaxed select-text min-h-[50px] whitespace-pre-wrap ${
                outputTone === "error"
                  ? "text-red-200"
                  : outputTone === "notice"
                    ? "text-amber-200"
                    : "text-zinc-100"
              }`}>
                {outputText ? (
                  outputText
                ) : (
                  <span className="text-zinc-600 italic select-none">Output will stream here.</span>
                )}
                {isGenerating && <span className="w-1.5 h-3 bg-zinc-100 inline-block ml-1 animate-pulse" />}
              </div>

              {/* Utility overlay widgets */}
              {outputText && !isGenerating && (
                <div className="flex justify-end pt-2">
                  <button
                    onClick={handleCopy}
                    className="flex items-center gap-1 bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 text-[9.5px] uppercase font-mono tracking-wide px-2 py-1 rounded text-zinc-400 hover:text-white transition-colors cursor-pointer select-none"
                  >
                    {copied ? (
                      <>
                        <Check size={11} className="text-emerald-400" />
                        <span className="text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy size={11} />
                        <span>Copy Output</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
