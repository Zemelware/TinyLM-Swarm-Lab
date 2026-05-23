/**
 * @file ModelInspector.tsx
 * @description Operational panel to inspect the exact training trace logs, config details,
 * and scientific notes compiled by an agent computer during its sandboxed training run.
 *
 * Use Cases:
 * 1. Code-wise comparison: Inspect the exact hyperparameter changes (using a clean code diff template).
 * 2. Diagnostics: Scroll through full train.log outputs to track learning rates and training stability.
 * 3. Research consolidation: Read the agent's notes describing key architectural improvements.
 */

import React, { useState } from "react";
import { Terminal, FileCode, Beaker, FileText, ArrowRight, Compass } from "lucide-react";
import { ExperimentNode } from "../types.js";

interface ModelInspectorProps {
  node: ExperimentNode | null;
  baselineNode: ExperimentNode | null;
}

export const ModelInspector: React.FC<ModelInspectorProps> = ({
  node,
  baselineNode,
}) => {
  const [activeTab, setActiveTab] = useState<"diff" | "logs" | "notes">("diff");

  console.log(`[INFO] Rendering ModelInspector. Selected Node: ${node ? node.id : "None"}`);

  if (!node) {
    return (
      <div className="bg-zinc-50 border border-zinc-250 border-dashed rounded-xl p-8 flex flex-col items-center justify-center text-center text-zinc-400 select-none h-64">
        <Compass size={36} className="text-zinc-300 mb-3" />
        <span className="font-semibold text-zinc-600 block text-sm">No Sandbox Selected</span>
        <span className="text-[11px] text-zinc-400 mt-1">Select any agent card or tree branch above to inspect its real training files.</span>
      </div>
    );
  }

  // Construct a beautiful mockup code-diff representation of the hyperparameter JSON settings
  // compared against the initial baseline parameters
  const renderConfigDiff = () => {
    const parentConfig = baselineNode ? baselineNode.hyperparameters : node.hyperparameters;
    const currentConfig = node.hyperparameters;

    const diffKeys = ["numLayers", "numHeads", "embedDim", "learningRate", "batchSize", "epochs"] as const;

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400 block select-none">
            Template Parameter Edits
          </span>
          <span className="text-[9px] bg-zinc-100 px-1.5 py-0.5 text-zinc-500 rounded font-mono">
            config.json
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Baseline config structure representation */}
          <div className="border border-zinc-200 rounded-lg overflow-hidden bg-zinc-50">
            <div className="bg-zinc-100 border-b border-zinc-200 py-1.5 px-3 block text-[10px] font-mono text-zinc-500 font-medium select-none truncate">
              Reference Template (Baseline Config)
            </div>
            <pre className="p-3 font-mono text-[11px] text-zinc-600 space-y-1 overflow-x-auto leading-relaxed">
              {"{"}
              {diffKeys.map((key) => (
                <div key={`baseline-${key}`} className="pl-4">
                  <span className="text-zinc-400">"{key}"</span>: <span className="text-zinc-600 font-semibold">{parentConfig[key]}</span>,
                </div>
              ))}
              {"}"}
            </pre>
          </div>

          {/* Target evolved config structure representation */}
          <div className="border border-zinc-950 rounded-lg overflow-hidden bg-zinc-950 text-zinc-100 shadow-md">
            <div className="bg-zinc-900 border-b border-zinc-950 py-1.5 px-3 block text-[10px] font-mono text-zinc-405 font-medium select-none truncate">
              Agent Config ({node.id.includes("baseline") ? "Standard" : "Modified Parameters"})
            </div>
            <pre className="p-3 font-mono text-[11px] text-zinc-300 space-y-1 overflow-x-auto leading-relaxed">
              <span className="text-zinc-500">{"{"}</span>
              {diffKeys.map((key) => {
                const changed = parentConfig[key] !== currentConfig[key];
                return (
                  <div 
                    key={`current-${key}`} 
                    className={`pl-4 rounded ${changed ? "bg-amber-950/40 text-amber-300 font-medium border-l-2 border-amber-500" : "text-zinc-400"}`}
                  >
                    <span>"{key}"</span>: <span>{currentConfig[key]}</span>
                    {changed && (
                      <span className="text-[9px] font-sans font-normal text-amber-500 italic ml-2.5 select-none">
                        (Modified from {parentConfig[key]})
                      </span>
                    )}
                    <span className="text-zinc-500">,</span>
                  </div>
                );
              })}
              <span className="text-zinc-500">{"}"}</span>
            </pre>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="bg-white rounded-xl border border-zinc-200 overflow-hidden shadow-sm flex flex-col min-h-[380px] justify-between">
      {/* Tab Control Header */}
      <div>
        <div className="bg-zinc-50 border-b border-zinc-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="truncate">
            <h3 className="text-sm font-semibold text-zinc-900 flex items-center gap-1.5 truncate">
              <Beaker size={16} className="text-zinc-600" />
              Sandbox Workspace: {node.agentName}
            </h3>
            <span className="text-[10px] text-zinc-500 font-mono tracking-wide mt-0.5 block">
              Node Path: {node.id}
            </span>
          </div>

          {/* Navigation Controls */}
          <div className="flex bg-zinc-200/60 p-0.5 rounded-lg border border-zinc-220 self-start sm:self-auto shrink-0 select-none">
            <button
              onClick={() => setActiveTab("diff")}
              className={`flex items-center gap-1 py-1 px-2.5 rounded-md text-[10px] font-medium transition-all ${
                activeTab === "diff" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              <FileCode size={11} /> Config Diff
            </button>
            <button
              onClick={() => setActiveTab("logs")}
              className={`flex items-center gap-1 py-1 px-2.5 rounded-md text-[10px] font-medium transition-all ${
                activeTab === "logs" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              <Terminal size={11} /> train.log
            </button>
            <button
              onClick={() => setActiveTab("notes")}
              className={`flex items-center gap-1 py-1 px-2.5 rounded-md text-[10px] font-medium transition-all ${
                activeTab === "notes" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              <FileText size={11} /> notes.md
            </button>
          </div>
        </div>

        {/* Console viewports body */}
        <div className="p-4 overflow-y-auto max-h-[320px]">
          {activeTab === "diff" && renderConfigDiff()}

          {activeTab === "logs" && (
            <div className="space-y-4">
              <span className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400 block select-none">
                Historical Session Trace Log
              </span>
              <div className="bg-zinc-950 rounded-lg p-3 border border-zinc-800 font-mono text-[10.5px] leading-relaxed text-emerald-400 min-h-[200px] overflow-x-auto select-text scrollbar-thin scrollbar-thumb-zinc-800">
                {node.logs.map((log, idx) => (
                  <div key={idx} className="whitespace-pre-wrap">
                    <span className="text-zinc-600 mr-2 select-none">[{idx + 1}]</span>
                    {log}
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "notes" && (
            <div className="space-y-3">
              <span className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400 block select-none">
                Hypotheses Rationale Summary (notes.md)
              </span>
              <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-4 prose prose-sm max-w-none text-xs text-zinc-700 leading-relaxed space-y-3 select-text">
                <div className="font-semibold text-sm text-zinc-900 flex items-center gap-1">
                  <ArrowRight size={13} className="text-zinc-500" /> Executive Research Summary
                </div>
                <p className="italic bg-white p-2.5 rounded border border-zinc-100 text-zinc-600 leading-normal">
                  "{node.notes || "No research analysis summary was generated for this baseline configuration."}"
                </p>
                <div className="text-[11px] border-t border-zinc-200/80 pt-2 text-zinc-500 font-sans flex items-center justify-between">
                  <span>Author Agent: **{node.agentName}** ({node.role})</span>
                  <span>Completed At: {node.completedAt ? new Date(node.completedAt).toLocaleTimeString() : "Pending"}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer statistics indicator */}
      {node.metrics && (
        <div className="bg-zinc-50 border-t border-zinc-200 py-2.5 px-4 flex items-center justify-end gap-4 text-[10.5px] font-mono text-zinc-500 select-none">
          <div>
            LOSS: <span className="font-bold text-zinc-850">{node.metrics.valLoss}</span>
          </div>
          <div className="text-zinc-300">|</div>
          <div>
            SIZE: <span className="font-bold text-zinc-850">{node.metrics.paramCount} parameters</span>
          </div>
          <div className="text-zinc-300">|</div>
          <div>
            RUNTIME: <span className="font-bold text-zinc-855">{parseFloat((node.metrics.runtimeMs / 1000).toFixed(2))} seconds</span>
          </div>
        </div>
      )}
    </div>
  );
};
