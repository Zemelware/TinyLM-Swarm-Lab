import React, { useState, useEffect } from "react";
import { Play, Copy, Check, Loader2 } from "lucide-react";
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

  useEffect(() => {
    if (initialSelectedId && playableExperiments.some((experiment) => experiment.id === initialSelectedId)) {
      setSelectedId(initialSelectedId);
    } else if (playableExperiments.length > 0 && !playableExperiments.some((experiment) => experiment.id === selectedId)) {
      setSelectedId(playableExperiments[0].id);
    } else if (playableExperiments.length === 0) {
      setSelectedId("");
    }
  }, [initialSelectedId, playableExperiments, selectedId]);

  const handleGenerate = async () => {
    if (!selectedId) return;

    setIsGenerating(true);
    setOutputText("");
    setOutputTone("default");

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

      let charIdx = 0;
      const interval = setInterval(() => {
        if (charIdx < output.length) {
          setOutputText((prev) => prev + output[charIdx]);
          charIdx++;
        } else {
          clearInterval(interval);
          setIsGenerating(false);
        }
      }, 15);
    } catch (err: unknown) {
      const error = err as Error & { code?: string };
      setOutputTone(error.code === "CHECKPOINT_UNAVAILABLE" ? "notice" : "error");
      setOutputText(
        error.code === "CHECKPOINT_UNAVAILABLE"
          ? `Checkpoint unavailable for this result.\n${error.message}`
          : `Inference failed while reading the selected checkpoint.\n${error.message}`
      );
      setIsGenerating(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(outputText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (completedExperiments.length === 0) {
    return (
      <div className="panel empty-state">
        No completed checkpoints yet. Finish a run first.
      </div>
    );
  }

  if (playableExperiments.length === 0) {
    return (
      <div className="panel empty-state">
        Completed experiments exist, but none produced checkpoint artifacts that can be sampled here.
      </div>
    );
  }

  return (
    <div className="panel space-y-6 p-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <label>
          <span className="label-xs">Target model</span>
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="input-field mt-2"
          >
            {playableExperiments.map((exp) => (
              <option key={exp.id} value={exp.id}>
                {exp.id.includes("baseline") ? "Baseline bigram" : `${exp.agentName} (${exp.metrics?.weightedScore})`}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span className="label-xs">Prompt</span>
          <input
            type="text"
            value={promptText}
            onChange={(e) => setPromptText(e.target.value)}
            placeholder="e.g. Once, Lily, Ben"
            disabled={isGenerating}
            className="input-field mt-2"
          />
        </label>

        <label>
          <div className="flex items-center justify-between">
            <span className="label-xs">Output length</span>
            <span className="text-xs font-medium tabular-nums text-ink-muted">{length}</span>
          </div>
          <input
            type="range"
            min={20}
            max={200}
            step={10}
            value={length}
            onChange={(e) => setLength(Number(e.target.value))}
            disabled={isGenerating}
            className="mt-3 w-full accent-accent"
          />
        </label>
      </div>

      <button
        type="button"
        onClick={handleGenerate}
        disabled={isGenerating || !selectedId}
        className="btn-primary w-full justify-center sm:w-auto"
      >
        {isGenerating ? (
          <>
            <Loader2 size={15} className="animate-spin" />
            Running inference…
          </>
        ) : (
          <>
            <Play size={15} />
            Run inference
          </>
        )}
      </button>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="label-xs">Output</span>
          {outputText && !isGenerating && (
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1 text-xs text-ink-faint transition-colors hover:text-ink"
            >
              {copied ? (
                <>
                  <Check size={12} className="text-success" />
                  Copied
                </>
              ) : (
                <>
                  <Copy size={12} />
                  Copy
                </>
              )}
            </button>
          )}
        </div>

        <div className={`terminal-block min-h-[120px] whitespace-pre-wrap ${
          outputTone === "error"
            ? "text-danger"
            : outputTone === "notice"
              ? "text-warning"
              : ""
        }`}>
          {outputText || (
            <span className="text-ink-faint/60 italic">Output will stream here.</span>
          )}
          {isGenerating && <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-terminal-text" />}
        </div>
      </div>
    </div>
  );
};
