/**
 * @file ExperimentTree.tsx
 * @description Renders the hierarchical tree mapping the evolutionary lineages of tested hypotheses.
 * It reads parent IDs from the experiment collection, coordinates horizontal/vertical coordinate grids,
 * renders bezier curve connectors, and outlines the lead champion branch with specific color boundaries.
 *
 * Use Cases:
 * 1. View lineage path: See exactly which baseline or hyperparameter branch spawned which descendant node.
 * 2. Visual interaction: Click any node to load its operational checkpoint to inspect parameters and train files.
 */

import React, { useMemo } from "react";
import { GitBranch, Star, Award, CornerDownRight } from "lucide-react";
import { ExperimentNode } from "../types.js";

interface ExperimentTreeProps {
  experiments: Record<string, ExperimentNode>;
  selectedId: string | null;
  onSelectNode: (id: string) => void;
  bestExperimentId: string | null;
}

interface TreeNode {
  id: string;
  name: string;
  score: number | null;
  status: string;
  hyp: string;
  x: number;
  y: number;
  level: number;
  parentId: string | null;
}

export const ExperimentTree: React.FC<ExperimentTreeProps> = ({
  experiments,
  selectedId,
  onSelectNode,
  bestExperimentId,
}) => {
  console.log(`[INFO] Compiling tree positions for ${Object.keys(experiments).length} nodes.`);

  // Compute layout offsets dynamically
  const { treeNodes, connectors, maxDepth, maxWidth } = useMemo(() => {
    const nodes = Object.values(experiments) as ExperimentNode[];
    if (nodes.length === 0) {
      return { treeNodes: [], connectors: [], maxDepth: 0, maxWidth: 0 };
    }

    // 1. Group nodes by depth level based on lineage recursion
    const levelMap: Record<string, number> = {};
    const getDepth = (id: string): number => {
      if (levelMap[id] !== undefined) return levelMap[id];
      const node = experiments[id];
      if (!node || !node.parentId) {
        levelMap[id] = 0;
        return 0;
      }
      const d = getDepth(node.parentId) + 1;
      levelMap[id] = d;
      return d;
    };

    nodes.forEach(n => getDepth(n.id));

    // Group nodes list by solved levels
    const nodesByLevel: Record<number, string[]> = {};
    nodes.forEach(n => {
      const lv = levelMap[n.id];
      if (!nodesByLevel[lv]) nodesByLevel[lv] = [];
      nodesByLevel[lv].push(n.id);
    });

    const activeLevels = Object.keys(nodesByLevel).map(Number).sort((a,b)=>a-b);
    const maxLv = activeLevels.length > 0 ? Math.max(...activeLevels) : 0;

    // 2. Allocate coordinates
    const computedNodes: Record<string, TreeNode> = {};
    const levelSpacingY = 110;
    const itemSpacingX = 140;

    // Baseline centered at level 0
    let maxLevelWidth = 1;
    activeLevels.forEach((lv) => {
      const ids = nodesByLevel[lv];
      maxLevelWidth = Math.max(maxLevelWidth, ids.length);
      const totalWidth = (ids.length - 1) * itemSpacingX;
      
      ids.forEach((id, index) => {
        const node = experiments[id];
        // X calculation centers nodes at each level group
        const xOffset = ids.length === 1 ? 0 : (index * itemSpacingX) - (totalWidth / 3.5);
        computedNodes[id] = {
          id: node.id,
          name: node.agentName,
          score: node.metrics?.weightedScore || null,
          status: node.status,
          hyp: node.hypothesis,
          x: 250 + xOffset, // Canvas frame midpoint
          y: 70 + (lv * levelSpacingY),
          level: lv,
          parentId: node.parentId
        };
      });
    });

    // 3. Build bezier connections
    const computedConnectors: { id: string; d: string; isChampion: boolean }[] = [];
    Object.values(computedNodes).forEach((child) => {
      if (child.parentId && computedNodes[child.parentId]) {
        const parent = computedNodes[child.parentId];
        
        // Draw elegant curve coordinates
        const x1 = parent.x;
        const y1 = parent.y;
        const x2 = child.x;
        const y2 = child.y;
        
        const controlY = y1 + (y2 - y1) / 2;
        const bezierD = `M ${x1} ${y1} C ${x1} ${controlY}, ${x2} ${controlY}, ${x2} ${y2}`;
        
        const isChampConnection = child.id === bestExperimentId;

        computedConnectors.push({
          id: `conn_${parent.id}_to_${child.id}`,
          d: bezierD,
          isChampion: isChampConnection
        });
      }
    });

    return {
      treeNodes: Object.values(computedNodes),
      connectors: computedConnectors,
      maxDepth: maxLv,
      maxWidth: maxLevelWidth
    };
  }, [experiments, bestExperimentId]);

  // Handle case where history is entirely empty
  if (treeNodes.length === 0) {
    return (
      <div className="bg-zinc-50 border border-zinc-200 border-dashed rounded-xl p-8 text-center text-zinc-400 font-sans">
        <GitBranch size={32} className="mx-auto mb-3 text-zinc-300" />
        No active experiments tracked. Trigger a research swarm run to start plotting.
      </div>
    );
  }

  // Calculate canvas responsive fitting box coordinates
  const canvasHeight = 120 + (maxDepth * 110);
  const viewBox = `0 0 500 ${canvasHeight}`;

  return (
    <div className="bg-white rounded-xl border border-zinc-205 p-4 shadow-sm space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-zinc-900 tracking-tight flex items-center gap-2">
          <GitBranch size={16} className="text-zinc-600" />
          Experiment Branch Lineage & Fork Map
        </h3>
        <p className="text-[11px] text-zinc-500">
          Beziers connect parent formulas with evolved child branches descendants. Highlighted nodes show current leading recipes.
        </p>
      </div>

      <div className="relative border border-zinc-100 rounded-lg bg-zinc-50 overflow-hidden flex justify-center">
        {/* Connection drawing SVG stage */}
        <svg 
          viewBox={viewBox} 
          className="w-full max-w-[500px] h-auto select-none"
          style={{ maxHeight: "380px" }}
        >
          {/* Connector curves segment */}
          <g>
            {connectors.map((c) => (
              <path
                key={c.id}
                d={c.d}
                fill="none"
                stroke={c.isChampion ? "#10b981" : "#d4d4d8"}
                strokeWidth={c.isChampion ? 2.5 : 1.5}
                strokeDasharray={c.isChampion ? "0" : "4 2"}
                className="transition-all duration-300"
              />
            ))}
          </g>

          {/* Interactive nodes segment */}
          <g>
            {treeNodes.map((node) => {
              const isSelected = selectedId === node.id;
              const isChampion = bestExperimentId === node.id;
              
              // Define node fills/borders
              let colorFill = "#ffffff";
              let colorStroke = "#d4d4d8";
              let animationClass = "";

              if (node.status === "running" || node.status === "evaluating") {
                colorStroke = "#f59e0b";
                animationClass = "animate-pulse";
              } else if (node.status === "completed") {
                colorStroke = isChampion ? "#10b981" : "#71717a";
              } else if (node.status === "failed") {
                colorStroke = "#ef4444";
              }

              return (
                <g 
                  key={node.id} 
                  transform={`translate(${node.x}, ${node.y})`}
                  className="cursor-pointer group"
                  onClick={() => onSelectNode(node.id)}
                >
                  {/* Selection backing glow circle */}
                  {isSelected && (
                    <circle
                      r={24}
                      fill="none"
                      stroke="#09090b"
                      strokeWidth={1.5}
                      strokeDasharray="2 1"
                      className="animate-[spin_10s_linear_infinite]"
                    />
                  )}

                  {/* Base interactive circle */}
                  <circle
                    r={16}
                    fill={colorFill}
                    stroke={colorStroke}
                    strokeWidth={isChampion ? 3.5 : isSelected ? 2.5 : 2}
                    className={`transition-all duration-300 group-hover:scale-110 ${animationClass}`}
                  />

                  {/* Icon representation inside node */}
                  {isChampion ? (
                    <Star 
                      size={10} 
                      className="text-emerald-600 fill-emerald-100" 
                      x={-5} 
                      y={-5} 
                    />
                  ) : node.level === 0 ? (
                    <GitBranch 
                      size={10} 
                      className="text-zinc-500" 
                      x={-5} 
                      y={-5} 
                    />
                  ) : (
                    <g transform="translate(-5, -6)">
                      <circle r={2} fill={colorStroke} cx={5} cy={6} />
                    </g>
                  )}

                  {/* Outer metadata flags */}
                  <foreignObject
                    x={-60}
                    y={20}
                    width={120}
                    height={40}
                    className="text-center pointer-events-none select-none"
                  >
                    <div className="flex flex-col items-center">
                      <span className={`text-[9px] font-medium leading-none tracking-tight transition-colors ${isSelected ? "text-zinc-950 font-semibold" : "text-zinc-600"} group-hover:text-zinc-950 truncate max-w-[100px]`}>
                        {node.id.includes("baseline") ? "Baseline" : node.name.split(" ")[0]}
                      </span>
                      {node.score !== null ? (
                        <span className={`text-[8px] font-mono leading-none mt-1 font-bold ${isChampion ? "text-emerald-600 bg-emerald-50 px-1 py-0.2 rounded border border-emerald-100" : "text-zinc-500"}`}>
                          Scr: {node.score}
                        </span>
                      ) : (
                        <span className="text-[7.5px] font-mono text-zinc-400 capitalize whitespace-nowrap mt-1 leading-none">
                          {node.status}
                        </span>
                      )}
                    </div>
                  </foreignObject>
                </g>
              );
            })}
          </g>
        </svg>

        {/* Selected Node Details Tooltip Overlay */}
        {selectedId && experiments[selectedId] && (
          <div className="absolute bottom-2 left-2 right-2 bg-zinc-950 text-white rounded-lg p-2.5 shadow-lg border border-zinc-800 text-xs flex items-center gap-2 select-none">
            <CornerDownRight size={14} className="text-emerald-400 shrink-0" />
            <div className="truncate flex-1">
              <span className="font-semibold text-[11px] block text-zinc-400 truncate">
                Selected Node: {experiments[selectedId].agentName} ({experiments[selectedId].id.slice(-8)})
              </span>
              <span className="text-[10px] text-zinc-200 block truncate">
                Hypothesis: "{experiments[selectedId].hypothesis}"
              </span>
            </div>
            {experiments[selectedId].metrics && (
              <div className="text-right shrink-0 border-l border-zinc-800 pl-2.5 font-mono text-[10px]">
                <div className="text-zinc-400 text-[8px] uppercase">SCORE</div>
                <div className="font-bold text-emerald-400">{experiments[selectedId].metrics?.weightedScore}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
