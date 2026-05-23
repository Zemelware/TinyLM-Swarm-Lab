import React, { useMemo } from "react";
import { ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, ZAxis, Tooltip, Cell } from "recharts";
import { ExperimentNode, ChartPoint } from "../types.js";

interface FrontierPlotProps {
  experiments: ExperimentNode[];
  bestExperimentId: string | null;
}

function calculateParetoFrontier(points: ChartPoint[]): ChartPoint[] {
  if (points.length === 0) return [];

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
  const { chartData, latestBestNode } = useMemo(() => {
    const completed = experiments.filter(e => e.status === "completed" && e.metrics);

    const points: ChartPoint[] = completed.map((e) => ({
      id: e.id,
      name: e.id.includes("baseline") ? "Baseline" : e.agentName,
      params: e.metrics!.paramCount,
      bitsPerCharacter: e.metrics!.bitsPerCharacter ?? e.metrics!.valLoss / Math.log(2),
      score: e.metrics!.weightedScore,
      isFrontier: false
    }));

    const frontier = calculateParetoFrontier(points);
    const frontierIds = new Set(frontier.map(f => f.id));

    points.forEach(p => {
      p.isFrontier = frontierIds.has(p.id);
    });

    const champ = experiments.find(e => e.id === bestExperimentId);

    return {
      chartData: points,
      latestBestNode: champ ? {
        name: champ.agentName,
        score: champ.metrics?.weightedScore || 0,
      } : null
    };
  }, [experiments, bestExperimentId]);

  if (chartData.length === 0) {
    return (
      <div className="empty-state">
        Waiting for completed experiments. The map appears after metrics are written.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {latestBestNode && (
        <div className="flex items-center justify-between gap-4 rounded-md bg-surface-sunken px-4 py-2.5">
          <p className="text-sm text-ink-muted">
            Current best: <span className="font-medium text-ink">{latestBestNode.name}</span>
          </p>
          <p className="text-sm tabular-nums">
            Score <span className="font-semibold text-success">{latestBestNode.score}</span>
          </p>
        </div>
      )}

      <div className="h-52 select-none">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 12, right: 12, bottom: 24, left: 8 }}>
            <XAxis
              type="number"
              dataKey="params"
              name="Model size"
              tick={{ fontSize: 10, fill: "oklch(0.62 0.01 255)" }}
              stroke="oklch(0.905 0.008 255)"
              tickLine={false}
              axisLine={{ stroke: "oklch(0.905 0.008 255)" }}
              label={{ value: "Parameters", position: "insideBottom", offset: -12, fontSize: 10, fill: "oklch(0.62 0.01 255)" }}
            />
            <YAxis
              type="number"
              dataKey="bitsPerCharacter"
              name="Prediction loss"
              domain={["auto", "auto"]}
              tick={{ fontSize: 10, fill: "oklch(0.62 0.01 255)" }}
              stroke="oklch(0.905 0.008 255)"
              tickLine={false}
              axisLine={{ stroke: "oklch(0.905 0.008 255)" }}
              label={{ value: "Loss (lower is better)", angle: -90, position: "insideLeft", offset: 12, fontSize: 10, fill: "oklch(0.62 0.01 255)" }}
            />
            <ZAxis type="number" dataKey="score" range={[48, 140]} />
            <Tooltip
              cursor={{ strokeDasharray: "3 3", stroke: "oklch(0.835 0.012 255)" }}
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const data = payload[0].payload as ChartPoint;
                  return (
                    <div className="rounded-md border border-border-strong bg-surface-raised px-3 py-2 text-xs shadow-sm">
                      <p className="font-medium text-ink">{data.name}</p>
                      <p className="mt-1 text-ink-muted">{data.params.toLocaleString()} params</p>
                      <p className="text-ink-muted">{data.bitsPerCharacter.toFixed(3)} bits/char</p>
                      <p className="mt-1 font-medium text-success">Score {data.score}</p>
                      {data.isFrontier && (
                        <p className="mt-1 text-accent">Pareto optimal</p>
                      )}
                    </div>
                  );
                }
                return null;
              }}
            />
            <Scatter name="Experiments" data={chartData}>
              {chartData.map((entry, index) => {
                const isChampion = entry.id === bestExperimentId;
                const fill = isChampion
                  ? "oklch(0.56 0.13 155)"
                  : entry.isFrontier
                    ? "oklch(0.52 0.13 255)"
                    : "oklch(0.72 0.01 255)";
                const stroke = isChampion
                  ? "oklch(0.48 0.12 155)"
                  : entry.isFrontier
                    ? "oklch(0.46 0.13 255)"
                    : "oklch(0.62 0.01 255)";

                return (
                  <Cell
                    key={`cell-${index}`}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isChampion ? 2 : 1.5}
                  />
                );
              })}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-5 text-xs text-ink-faint">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-success" />
          Best score
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-accent" />
          Pareto frontier
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-ink-faint" />
          Other
        </span>
      </div>
    </div>
  );
};
