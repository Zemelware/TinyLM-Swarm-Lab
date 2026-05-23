/**
 * @file FrontierPlot.tsx
 * @description Renders a 2D scatter plot that explains model quality versus size.
 *
 * Use Cases:
 * 1. Track efficiency boundary: Identify the most parameter-efficient models found under constraints.
 * 2. Visual comparison: Highlight the baseline, the active search points, and the current lead model champion.
 */

import React, { useMemo } from "react";
import { ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, ZAxis, Tooltip, Cell, Label } from "recharts";
import { Award, Info, Minimize2 } from "lucide-react";
import { ExperimentNode, ChartPoint } from "../types.js";

interface FrontierPlotProps {
  experiments: ExperimentNode[];
  bestExperimentId: string | null;
}

/**
 * Calculates which models sit on the mathematically optimal Pareto frontier.
 * A model is on the frontier if there is no other model that is both smaller (fewer parameters)
 * AND higher quality (smaller validation bits-per-char loss).
 */
function calculateParetoFrontier(points: ChartPoint[]): ChartPoint[] {
  if (points.length === 0) return [];

  // Sort by parameter size ascending, then by loss ascending
  const sorted = [...points].sort((a, b) => {
    if (a.params !== b.params) return a.params - b.params;
    return a.bitsPerCharacter - b.bitsPerCharacter;
  });

  const frontier: ChartPoint[] = [];
  let minLossSeenSoFar = Infinity;

  for (const pt of sorted) {
    if (pt.bitsPerCharacter < minLossSeenSoFar) {
      frontier.push(pt);
      minLossSeenSoFar = pt.bitsPerCharacter;
    }
  }

  return frontier;
}

export const FrontierPlot: React.FC<FrontierPlotProps> = ({
  experiments,
  bestExperimentId,
}) => {
  console.log(`[INFO] Compiling frontier points for Pareto charts with ${experiments.length} nodes.`);

  // Prepare chart dataset points
  const { chartData, frontierPoints, latestBestNode } = useMemo(() => {
    // Collect completed models with metrics
    const completed = experiments.filter(e => e.status === "completed" && e.metrics);
    
    const points: ChartPoint[] = completed.map((e) => ({
      id: e.id,
      name: e.id.includes("baseline") ? "Baseline" : e.agentName,
      params: e.metrics!.paramCount,
      bitsPerCharacter: e.metrics!.bitsPerCharacter ?? e.metrics!.valLoss / Math.log(2),
      score: e.metrics!.weightedScore,
      isFrontier: false
    }));

    // Find the mathematical frontier list
    const frontier = calculateParetoFrontier(points);
    const frontierIds = new Set(frontier.map(f => f.id));

    // Label coordinates
    points.forEach(p => {
      p.isFrontier = frontierIds.has(p.id);
    });

    const champ = experiments.find(e => e.id === bestExperimentId);

    return {
      chartData: points,
      frontierPoints: frontier,
      latestBestNode: champ ? {
        id: champ.id,
        name: champ.agentName,
        score: champ.metrics?.weightedScore || 0,
        loss: champ.metrics?.bitsPerCharacter || 0,
        params: champ.metrics?.paramCount || 0
      } : null
    };
  }, [experiments, bestExperimentId]);

  if (chartData.length === 0) {
    return (
      <div className="bg-zinc-50 border border-zinc-200 border-dashed rounded-xl p-8 text-center text-zinc-400 font-sans">
        <Minimize2 size={32} className="mx-auto mb-3 text-zinc-300" />
        Waiting for completed experiments. The efficiency map will appear after metrics are written.
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-zinc-200 p-4 shadow-sm space-y-4">
      {/* Header section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900 tracking-tight flex items-center gap-2">
            <Info size={16} className="text-blue-600" />
            Model Efficiency Map
          </h3>
          <p className="text-[11px] text-zinc-500">
            Each dot is a completed experiment. Lower means better text prediction; farther left means a smaller model. The best trade-offs sit closest to the bottom-left.
          </p>
        </div>
        {latestBestNode && (
          <div className="bg-amber-50 rounded-lg p-2 border border-amber-100 flex items-center gap-2 shrink-0">
            <Award size={15} className="text-amber-600" />
            <div className="text-[10px] leading-tight">
              <span className="font-semibold block text-zinc-800">Lead Model Champion</span>
              <span className="font-mono text-zinc-650">
                Score: <span className="font-bold text-amber-800">{latestBestNode.score}</span> | Loss: {latestBestNode.loss}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Recharts responsive grid container */}
      <div className="h-56 mt-2 relative select-none">
        <ResponsiveContainer width="100%" height="105%">
          <ScatterChart margin={{ top: 15, right: 15, bottom: 15, left: 10 }}>
            <XAxis 
              type="number" 
              dataKey="params" 
              name="Model size" 
              tick={{ fontSize: 9, fill: "#71717a" }}
              stroke="#e4e4e7"
            >
              <Label value="Smaller model ← parameter count → larger model" offset={-6} position="insideBottom" style={{ fontSize: 9, fill: "#71717a" }} />
            </XAxis>
            <YAxis 
              type="number" 
              dataKey="bitsPerCharacter" 
              name="Prediction loss" 
              domain={["auto", "auto"]}
              tick={{ fontSize: 9, fill: "#71717a" }}
              stroke="#e4e4e7"
            >
              <Label value="Better prediction ↑ lower loss" angle={-90} position="insideLeft" style={{ fontSize: 9, fill: "#71717a" }} />
            </YAxis>
            <ZAxis type="number" dataKey="score" range={[40, 160]} />
            <Tooltip 
              cursor={{ strokeDasharray: "3 3", stroke: "#e4e4e7" }}
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const data = payload[0].payload as ChartPoint;
                  return (
                    <div className="bg-zinc-950 text-white p-2.5 rounded-lg border border-zinc-800 shadow-xl text-[10px] font-sans">
                      <div className="font-semibold text-zinc-400 mb-0.5">{data.name}</div>
                      <div className="font-mono space-y-0.5">
                        <div className="text-zinc-300">Model size: <span className="text-white">{data.params} params</span></div>
                        <div className="text-zinc-300">Prediction loss: <span className="text-white">{data.bitsPerCharacter} bits/char</span></div>
                        <div className="mt-1 text-emerald-400">Overall score: <span className="font-bold">{data.score}</span></div>
                      </div>
                      {data.isFrontier && (
                        <div className="bg-emerald-950/40 text-emerald-400 border border-emerald-800 rounded px-1.5 py-0.5 mt-1.5 text-center font-semibold uppercase text-[8px] tracking-wide">
                          Best trade-off
                        </div>
                      )}
                    </div>
                  );
                }
                return null;
              }}
            />
            
            {/* Draw Scatter spots for experiments */}
            <Scatter name="Experiments" data={chartData}>
              {chartData.map((entry, index) => {
                const isChampion = entry.id === bestExperimentId;
                const fill = isChampion 
                  ? "#10b981" 
                  : entry.isFrontier 
                    ? "#3b82f6" 
                    : "#a1a1aa";
                const stroke = isChampion ? "#047857" : entry.isFrontier ? "#1d4ed8" : "#71717a";

                return (
                  <Cell 
                    key={`cell-${index}`} 
                    fill={fill} 
                    stroke={stroke} 
                    strokeWidth={isChampion ? 2.5 : 1.5}
                  />
                );
              })}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>

      {/* Legend guide flags */}
      <div className="flex items-center justify-center gap-4 text-[10px] font-sans text-zinc-500 pt-1">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border border-emerald-700" />
          <span>Current best score</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-500 border border-blue-700" />
          <span>Best trade-off</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-zinc-400 border border-zinc-650" />
          <span>Other experiment</span>
        </div>
      </div>

      <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-[11px] leading-5 text-blue-950">
        A best trade-off means no other completed model is both smaller and better. If a gray dot is above or to the right of a blue dot, it is usually less efficient.
      </div>
    </div>
  );
};
