/**
 * @file App.tsx
 * @description Master entry component for TinyLM Swarm Lab.
 * It coordinates polling of active server state, mounts all diagnostic sub-panels
 * including FleetView, ExperimentTree, FrontierPlot, ModelInspector, and Playground.
 * Includes form settings to start new research runs and compile final publishing model cards.
 *
 * Use Cases:
 * 1. Global dashboard orchestration: Pools /api/swarm/status to update charts.
 * 2. Swarm launches: Set hyperparameter constraints and dataset selections.
 * 3. Evolved Branching: Trigger parent-child forking cycles.
 * 4. Model Card publishing: Generates complete Markdown documentation.
 */

import React, { useState, useEffect } from "react";
import {
  Sparkles,
  Play,
  Cpu,
  BookOpen,
  Award,
  BookOpenCheck,
  RotateCcw,
  RefreshCw,
  GitFork,
  CheckCircle,
  FileText,
  AlertCircle,
  Clock,
  Settings,
  Flame,
  HelpCircle,
  Activity,
  TrendingUp,
  BarChart2,
  List,
  Info,
  Layers,
  Search,
  Check,
  Eye,
  Terminal
} from "lucide-react";

import { CENTRAL_CONFIG, TrainingDataset } from "./config.js";
import { SwarmRun, ExperimentNode } from "./types.js";
import { FleetView } from "./components/FleetView.js";
import { ExperimentTree } from "./components/ExperimentTree.js";
import { FrontierPlot } from "./components/FrontierPlot.js";
import { ModelInspector } from "./components/ModelInspector.js";
import { Playground } from "./components/Playground.js";

export default function App() {
  // App scheduling states
  const [swarmState, setSwarmState] = useState<SwarmRun | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isLaunching, setIsLaunching] = useState<boolean>(false);
  const [runMode, setRunMode] = useState<"real" | "simulated">("simulated");
  const [activeTab, setActiveTab] = useState<string>("setup");
  const [numAgents, setNumAgents] = useState<number>(4);
  const [logSearch, setLogSearch] = useState<string>("");
  const [logFilter, setLogFilter] = useState<string>("all");
  
  // Custom form inputs
  const [customObjective, setCustomObjective] = useState<string>(
    "Find the best language-model recipe under 10M parameters and 3-minute training budget."
  );
  const [datasetId, setDatasetId] = useState<string>("tinystories_reasoning");
  const [paramBudget, setParamBudget] = useState<number>(CENTRAL_CONFIG.constraints.defaultParamBudget);
  const [timeBudget, setTimeBudget] = useState<number>(CENTRAL_CONFIG.constraints.defaultTimeBudget);

  // Model Card compile states
  const [modelCard, setModelCard] = useState<string>("");
  const [isCompilingCard, setIsCompilingCard] = useState<boolean>(false);

  // Active status polling hook
  useEffect(() => {
    let timer: NodeJS.Timeout;

    const pollStatus = async () => {
      try {
        const response = await fetch("/api/swarm/status");
        if (response.ok) {
          const data: SwarmRun = await response.json();
          setSwarmState(data);
          
          // Auto-sync selection to lead experiment node if none is selected yet
          if (data.bestExperimentId && !selectedNodeId) {
            setSelectedNodeId(data.bestExperimentId);
          }
        }
      } catch (err) {
        console.error("Failed to poll orchestrator status", err);
      }

      // Keep polling recursively if swarm is currently running
      timer = setTimeout(pollStatus, 2000);
    };

    pollStatus();
    return () => clearTimeout(timer);
  }, [selectedNodeId]);

  console.log("[INFO] Core dashboard rendered state updated.");

  /**
   * Action: Start a new Swarm Run
   */
  const handleStartSwarm = async () => {
    setIsLaunching(true);
    setModelCard("");
    setSelectedNodeId(null);

    console.log(`[INFO] Triggering start swarm with mode: ${runMode}`);

    try {
      const response = await fetch("/api/swarm/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          objective: customObjective,
          datasetId,
          paramBudget,
          timeBudget,
          mode: runMode,
          numAgents
        })
      });

      if (!response.ok) throw new Error("Server started error");
      const data = await response.json();
      console.log("[INFO] Swarm successfully initialized. Redirecting view pathways.", data);
      
      // Auto transition to Fleet tab so the user sees live training consoles immediately
      setActiveTab("fleet");
    } catch (err) {
      console.error("Swarm launch failed", err);
    } finally {
      setIsLaunching(false);
    }
  };

  /**
   * Action: Branch and evolve selected hyperparameter configuration
   */
  const handleBranchNode = async () => {
    if (!selectedNodeId) return;

    console.log(`[INFO] Requesting parent branch evolution from node: ${selectedNodeId}`);

    try {
      const response = await fetch("/api/swarm/branch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentId: selectedNodeId,
          mode: runMode
        })
      });

      if (!response.ok) throw new Error("Branching error in endpoint");
      const data = await response.json();
      console.log(`[INFO] Daughter node registered successfully. Enqueueing training parameters: ${data.childId}`);
    } catch (err) {
      console.error("Branching execution failed", err);
    }
  };

  /**
   * Action: Compile and write Hugging Face model card from results
   */
  const handleCompileModelCard = async () => {
    if (!swarmState?.bestExperimentId) return;

    setIsCompilingCard(true);
    setModelCard("");

    console.log(`[INFO] Compiling HF Model Card for best candidate: ${swarmState.bestExperimentId}`);

    try {
      const response = await fetch("/api/swarm/generate_model_card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          championId: swarmState.bestExperimentId
        })
      });

      if (response.ok) {
        const data = await response.json();
        setModelCard(data.markdown || "");
      } else {
        throw new Error("Model card compilation endpoint failed");
      }
    } catch (err) {
      console.error("Failed to compile model card", err);
      setModelCard("Failed to generate model card. Ensure your server-side API Key is configured.");
    } finally {
      setIsCompilingCard(false);
    }
  };

  // Build metrics arrays representing historical datasets
  const datasetList = CENTRAL_CONFIG.datasets;

  // Derive helper components for child maps
  const experimentsList = swarmState ? Object.values(swarmState.experiments) as ExperimentNode[] : [];
  const completedExperimentsList = experimentsList.filter(e => e.status === "completed");
  const selectedNode = (swarmState && selectedNodeId) ? swarmState.experiments[selectedNodeId] : null;
  const baselineNode = swarmState ? (Object.values(swarmState.experiments) as ExperimentNode[]).find(e => e.id.includes("baseline")) || null : null;

  return (
    <div className="min-h-screen bg-zinc-50 pb-16 font-sans antialiased text-zinc-900 select-none">
      {/* Visual Navigation Banner */}
      <header className="bg-zinc-950 text-white border-b border-zinc-900">
        <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="bg-gradient-to-br from-amber-400 to-rose-500 p-2 rounded-xl text-black shadow-md">
              <Cpu size={24} className="animate-[spin_4s_linear_infinite]" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white font-sans">
                TinyLM Swarm Lab
              </h1>
              <p className="text-xs text-zinc-400 font-mono tracking-wider">
                Managed Agent Model discovery foundry • Powered by Gemini 3.5 Flash
              </p>
            </div>
          </div>
          
          {/* Diagnostic indicators */}
          <div className="flex flex-wrap items-center gap-3 select-none">
            {/* Simulation mode selector */}
            <div className="flex items-center bg-zinc-900 border border-zinc-800 rounded-lg p-1 text-[10px] font-mono tracking-wide">
              <button
                onClick={() => setRunMode("simulated")}
                className={`px-2 py-1 rounded transition-colors ${
                  runMode === "simulated" ? "bg-amber-500 font-bold text-zinc-950 shadow" : "text-zinc-400 hover:text-white"
                }`}
              >
                Simulated Run
              </button>
              <button
                onClick={() => setRunMode("real")}
                className={`px-2 py-1 rounded transition-colors ${
                  runMode === "real" ? "bg-emerald-500 font-bold text-zinc-950 shadow animate-pulse" : "text-zinc-400 hover:text-white"
                }`}
              >
                Real CPU training
              </button>
            </div>

            {/* Run Status Flag */}
            {swarmState && swarmState.status !== "idle" && (
              <div className={`px-2.5 py-1 rounded-full text-[10px] font-medium border flex items-center gap-1.5 ${
                swarmState.status === "running" ? "bg-amber-950 text-amber-300 border-amber-900" : "bg-emerald-950 text-emerald-300 border-emerald-900"
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${swarmState.status === "running" ? "bg-amber-400 animate-ping" : "bg-emerald-400 animate-pulse"}`} />
                <span className="uppercase tracking-wider font-semibold font-mono">{swarmState.status}</span>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Persistent Swarm Stats General Info Banner */}
      {swarmState && (
        <section className="bg-white border-b border-zinc-200 py-3 shadow-xs">
          <div className="max-w-7xl mx-auto px-4 grid grid-cols-2 md:grid-cols-4 gap-4 divide-y-0 md:divide-x divide-zinc-150">
            <div className="p-1 px-3">
              <span className="text-[9px] uppercase tracking-wider font-semibold text-zinc-400 block mb-0.5">Active Project</span>
              <div className="text-xs font-bold text-zinc-800 truncate" title={swarmState.objective}>
                {swarmState.objective}
              </div>
            </div>
            <div className="p-1 px-3">
              <span className="text-[9px] uppercase tracking-wider font-semibold text-zinc-400 block mb-0.5">Target Corpus</span>
              <div className="text-xs font-mono font-bold text-zinc-700">
                {CENTRAL_CONFIG.datasets.find(d => d.id === swarmState.targetDatasetId)?.name || swarmState.targetDatasetId}
              </div>
            </div>
            <div className="p-1 px-3">
              <span className="text-[9px] uppercase tracking-wider font-semibold text-zinc-400 block mb-0.5">Managed Agents Fleet</span>
              <div className="text-xs font-bold text-zinc-800 flex items-center gap-1.5 font-mono">
                {experimentsList.length > 0 ? (
                  <>
                    <span className="text-zinc-650">{experimentsList.length - 1} Agents deployed</span>
                    <span className="text-[10px] text-zinc-400">({completedExperimentsList.length} completed)</span>
                  </>
                ) : (
                  "N/A"
                )}
              </div>
            </div>
            <div className="p-1 px-3">
              <span className="text-[9px] uppercase tracking-wider font-semibold text-zinc-400 block mb-0.5">Current Lead Champion</span>
              {swarmState.bestExperimentId ? (
                <div className="text-xs font-bold text-emerald-600 font-mono truncate">
                  ★ {swarmState.experiments[swarmState.bestExperimentId]?.agentName || "Baseline"}
                  <span className="text-[10px] text-zinc-400 ml-1">
                    (Score: {swarmState.experiments[swarmState.bestExperimentId]?.metrics?.weightedScore || 0})
                  </span>
                </div>
              ) : (
                <div className="text-xs text-zinc-400 italic">No evaluated candidates yet</div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Tabs list navigation */}
      <div className="max-w-7xl mx-auto px-4 mt-6">
        <div className="flex border-b border-zinc-200 overflow-x-auto scrollbar-none gap-1 bg-white p-1 rounded-xl shadow-xs border border-zinc-200/60 max-w-5xl">
          <button
            onClick={() => setActiveTab("setup")}
            className={`flex items-center gap-2 py-2 px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-all select-none cursor-pointer ${
              activeTab === "setup" ? "bg-zinc-950 text-white shadow-md font-bold" : "text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100"
            }`}
          >
            <Settings size={14} />
            <span>1. Control Room & Concepts</span>
          </button>

          <button
            onClick={() => setActiveTab("orchestrator")}
            className={`flex items-center gap-2 py-2 px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-all select-none cursor-pointer ${
              activeTab === "orchestrator" ? "bg-zinc-950 text-white shadow-md font-bold" : "text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100"
            }`}
          >
            <Eye size={14} />
            <span>2. Orchestrator Console</span>
            {swarmState && swarmState.status === "running" && (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            )}
          </button>
          
          <button
            onClick={() => setActiveTab("fleet")}
            className={`flex items-center gap-2 py-2 px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-all select-none cursor-pointer ${
              activeTab === "fleet" ? "bg-zinc-950 text-white shadow-md font-bold" : "text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100"
            }`}
          >
            <Activity size={14} />
            <span>3. Discovery Fleet</span>
            {swarmState && swarmState.status === "running" && (
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            )}
          </button>

          <button
            onClick={() => setActiveTab("tree")}
            className={`flex items-center gap-2 py-2 px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-all select-none cursor-pointer ${
              activeTab === "tree" ? "bg-zinc-950 text-white shadow-md font-bold" : "text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100"
            }`}
          >
            <GitFork size={14} />
            <span>4. Evolution Tree</span>
          </button>

          <button
            onClick={() => setActiveTab("pareto")}
            className={`flex items-center gap-2 py-2 px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-all select-none cursor-pointer ${
              activeTab === "pareto" ? "bg-zinc-950 text-white shadow-md font-bold" : "text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100"
            }`}
          >
            <BarChart2 size={14} />
            <span>5. Pareto Efficiency</span>
          </button>

          <button
            onClick={() => setActiveTab("sandbox")}
            className={`flex items-center gap-2 py-2 px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-all select-none cursor-pointer ${
              activeTab === "sandbox" ? "bg-zinc-950 text-white shadow-md font-bold" : "text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100"
            }`}
          >
            <Layers size={14} />
            <span>6. Model Lab & Sandbox</span>
          </button>
        </div>
      </div>

      {/* Main Workspace Body */}
      <main className="max-w-7xl mx-auto px-4 mt-6">
        
        {/* TAB 1: Setup & ML Concept Dictionary */}
        {activeTab === "setup" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            
            {/* SETUP FORM (Left 5-columns) */}
            <div className="lg:col-span-5 bg-white rounded-xl border border-zinc-200 p-6 shadow-sm space-y-5">
              <div className="border-b border-zinc-100 pb-3">
                <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                  <Settings size={16} className="text-zinc-500" />
                  Commission Swarm Lab Discovery
                </h3>
                <p className="text-xs text-zinc-500 mt-1">
                  Specify research objectives and boundaries. Custom sandboxes will be created dynamically.
                </p>
              </div>

              {/* Research target description */}
              <div className="space-y-1.5">
                <label className="text-[10px] uppercase font-semibold text-zinc-400 tracking-wider">
                  Objective Target
                </label>
                <textarea
                  value={customObjective}
                  onChange={(e) => setCustomObjective(e.target.value)}
                  disabled={swarmState?.status === "running" || isLaunching}
                  rows={3}
                  className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2.5 text-xs text-zinc-800 focus:outline-none focus:ring-1 focus:ring-zinc-950 disabled:bg-zinc-100 disabled:cursor-not-allowed leading-relaxed"
                />
              </div>

              {/* Number of Dynamic Agents Slider */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-[10px] uppercase font-bold text-zinc-400 tracking-wider">
                    Dynamic Managed Agents
                  </label>
                  <span className="text-xs font-mono font-bold text-zinc-950 bg-zinc-100 px-2 py-0.5 rounded border border-zinc-200">
                    {numAgents} Sandbox Units
                  </span>
                </div>
                <div className="flex items-center gap-3 bg-zinc-50 border border-zinc-200 rounded-lg p-2.5">
                  <Cpu size={14} className="text-zinc-400 shrink-0 animate-pulse" />
                  <input
                    type="range"
                    min={2}
                    max={8}
                    step={1}
                    value={numAgents}
                    onChange={(e) => setNumAgents(Number(e.target.value))}
                    disabled={swarmState?.status === "running" || isLaunching}
                    className="w-full accent-zinc-950 h-1 cursor-pointer"
                  />
                </div>
                <p className="text-[10px] text-zinc-400 leading-tight">
                  Propose, create and test different architectural settings for exactly {numAgents} simulated machine-learning experts concurrently.
                </p>
              </div>

              {/* Selection Dataset */}
              <div className="space-y-1.5">
                <label className="text-[10px] uppercase font-semibold text-zinc-400 tracking-wider">
                  Target Corpus
                </label>
                <select
                  value={datasetId}
                  onChange={(e) => setDatasetId(e.target.value)}
                  disabled={swarmState?.status === "running" || isLaunching}
                  className="w-full bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-2 text-xs text-zinc-800 font-medium focus:outline-none focus:ring-1 focus:ring-zinc-950 disabled:bg-zinc-100"
                >
                  {datasetList.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} • {d.description.slice(0, 42)}...
                    </option>
                  ))}
                </select>
              </div>

              {/* Constraints matrix limits */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[9px] uppercase font-semibold text-zinc-400 tracking-wider">
                    Size limit
                  </label>
                  <select
                    value={paramBudget}
                    onChange={(e) => setParamBudget(Number(e.target.value))}
                    disabled={swarmState?.status === "running" || isLaunching}
                    className="w-full bg-zinc-50 border border-zinc-200 rounded-lg px-2 py-1.5 text-xs text-zinc-800 focus:outline-none disabled:bg-zinc-100"
                  >
                    <option value={1000000}>1M parameters</option>
                    <option value={5000000}>5M parameters</option>
                    <option value={10000000}>10M parameters</option>
                    <option value={20000000}>20M parameters</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] uppercase font-semibold text-zinc-400 tracking-wider">
                    Run deadline
                  </label>
                  <select
                    value={timeBudget}
                    onChange={(e) => setTimeBudget(Number(e.target.value))}
                    disabled={swarmState?.status === "running" || isLaunching}
                    className="w-full bg-zinc-50 border border-zinc-200 rounded-lg px-2 py-1.5 text-xs text-zinc-800 focus:outline-none disabled:bg-zinc-100"
                  >
                    <option value={60}>1 Minute</option>
                    <option value={180}>3 Minutes</option>
                    <option value={300}>5 Minutes</option>
                    <option value={600}>10 Minutes</option>
                  </select>
                </div>
              </div>

              {/* Actions trigger button */}
              <button
                onClick={handleStartSwarm}
                disabled={swarmState?.status === "running" || isLaunching}
                className="w-full bg-zinc-950 hover:bg-zinc-900 border border-zinc-850 text-white font-semibold text-xs py-2.5 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:bg-zinc-200 disabled:border-zinc-200 disabled:cursor-not-allowed uppercase tracking-wider"
              >
                {isLaunching ? (
                  <>
                    <Cpu size={14} className="animate-spin text-zinc-400" />
                    <span>Launching Managed Agents...</span>
                  </>
                ) : swarmState?.status === "running" ? (
                  <>
                    <RefreshCw size={12} className="animate-spin text-amber-500" />
                    <span>Evolving active settings...</span>
                  </>
                ) : (
                  <>
                    <Play size={10} className="fill-white" />
                    <span>Boot New Experiment Swarm</span>
                  </>
                )}
              </button>
            </div>

            {/* INTERACTIVE GLOSSARY PANEL (Right 7-columns) */}
            <div className="lg:col-span-7 bg-white rounded-xl border border-zinc-200 p-6 shadow-sm space-y-4">
              <div className="border-b border-zinc-100 pb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                    <HelpCircle size={16} className="text-blue-500" />
                    Neural Net Training Primer
                  </h3>
                  <p className="text-xs text-zinc-500 mt-1">
                    An intuitive glossary for understanding model optimization, loss metrics, and the Pareto frontier.
                  </p>
                </div>
                <span className="text-[10px] uppercase font-mono tracking-wider bg-blue-50 text-blue-700 border border-blue-150 px-2 py-0.5 rounded-full select-none">
                  Beginner Friendly
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-zinc-50 p-3.5 border border-zinc-150 rounded-lg space-y-1.5 hover:border-zinc-300 transition-colors">
                  <span className="text-[11px] font-bold text-zinc-900 flex items-center gap-1.5 uppercase tracking-wide">
                    <Layers size={13} className="text-zinc-650" />
                    Bigram Language Models
                  </span>
                  <p className="text-xs text-zinc-500 leading-normal">
                    The simplest text engine. Next-letter predictions are made by reading only the current letter and applying transition probabilities. It sets the baseline logic for advanced models.
                  </p>
                </div>

                <div className="bg-zinc-50 p-3.5 border border-zinc-150 rounded-lg space-y-1.5 hover:border-zinc-300 transition-colors">
                  <span className="text-[11px] font-bold text-zinc-900 flex items-center gap-1.5 uppercase tracking-wide">
                    <Settings size={13} className="text-zinc-650" />
                    Hyperparameters
                  </span>
                  <p className="text-xs text-zinc-500 leading-normal">
                    The "control knobs" configured before training. Adjusting embedding dimensions, layers, epochs, learning rate, and batch size alters how fast and how well the model learns.
                  </p>
                </div>

                <div className="bg-zinc-50 p-3.5 border border-zinc-150 rounded-lg space-y-1.5 hover:border-zinc-300 transition-colors">
                  <span className="text-[11px] font-bold text-zinc-900 flex items-center gap-1.5 uppercase tracking-wide">
                    <Flame size={13} className="text-rose-500" />
                    Validation Loss (Entropy)
                  </span>
                  <p className="text-xs text-zinc-500 leading-normal">
                    The model's "error score" on text it has never seen before. Lower is better! In character models, we measure this in <strong>Bits-Per-Character (BPC)</strong> loss.
                  </p>
                </div>

                <div className="bg-zinc-50 p-3.5 border border-zinc-150 rounded-lg space-y-1.5 hover:border-zinc-300 transition-colors">
                  <span className="text-[11px] font-bold text-zinc-900 flex items-center gap-1.5 uppercase tracking-wide">
                    <TrendingUp size={13} className="text-emerald-500" />
                    Pareto frontier
                  </span>
                  <p className="text-xs text-zinc-500 leading-normal">
                    The line showing models with the absolute best trade-offs. A model is on the Pareto Frontier if it has either been made smaller with no reduction in quality, or improved in quality with no increase in size.
                  </p>
                </div>
              </div>

              {/* Extra education card */}
              <div className="bg-amber-50/50 p-4 border border-amber-200/60 rounded-lg flex gap-3 mt-2">
                <Info size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <span className="text-xs font-bold text-amber-900 block leading-tight">What are our Swarm Agents doing?</span>
                  <p className="text-[11.5px] text-zinc-650 leading-relaxed">
                    Under the hood, Gemini generates creative hypotheses based on your objective. It then starts isolated sandbox workspaces on actual CPU training loops, testing different hyperparameter recipes. As the study finishes, you can fork any model block to breed a second generation of hyperparameters!
                  </p>
                </div>
              </div>
            </div>

          </div>
        )}

        {/* TAB 2: Orchestrator Agent Cognitive Console */}
        {activeTab === "orchestrator" && (
          <div className="space-y-6">
            <div className="bg-zinc-900 text-zinc-100 p-6 rounded-xl border border-zinc-800 shadow-lg flex flex-col md:flex-row items-normal md:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-sm font-bold font-mono tracking-tight text-white flex items-center gap-2">
                  <Terminal className="text-emerald-400 shrink-0 animate-pulse" size={16} />
                  Orchestrator Agent Cognitive Console
                </h3>
                <p className="text-xs text-zinc-300 max-w-2xl leading-normal">
                  View full telemetry on how the orchestrator orchestrates the swarm study, constructs raw prompts for Gemini, schedules isolated sandboxes, and adjusts evaluation weights.
                </p>
              </div>
              <div className="flex gap-2 shrink-0 select-none">
                <div className="text-right">
                  <span className="text-[9px] uppercase tracking-wider font-semibold text-zinc-400 block mb-0.5">Active LLM Director</span>
                  <span className="text-xs font-bold font-mono bg-zinc-800 px-2.5 py-1 rounded text-emerald-400 border border-zinc-700">
                    Gemini 3.5 Flash
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              
              {/* Telemetry scrolling workspace logs (Left 7-columns) */}
              <div className="lg:col-span-7 bg-zinc-950 border border-zinc-900 rounded-xl shadow-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-900 pb-4">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                    <span className="w-2.5 h-2.5 rounded-full bg-green-500" />
                    <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 ml-1 font-bold">
                      telemetry-feed:~/aistudio_swarm$
                    </span>
                  </div>
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 text-zinc-500" size={12} />
                    <input
                      type="text"
                      placeholder="Grep active logs..."
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      className="bg-zinc-900 text-zinc-200 border border-zinc-800 rounded-md py-1.5 pl-7 pr-3 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-zinc-700 w-full sm:w-44"
                    />
                  </div>
                </div>

                {/* Filter chip shortcuts list */}
                <div className="flex flex-wrap gap-1.5 pb-1">
                  {[
                    { id: "all", label: "All Telemetry", count: (swarmState?.orchestratorLogs || []).length },
                    { id: "prompts", label: "Gemini Prompts", count: (swarmState?.orchestratorLogs || []).filter(l => l.toLowerCase().includes("prompt") || l.toLowerCase().includes("gpt")).length },
                    { id: "decisions", label: "Agent Configs", count: (swarmState?.orchestratorLogs || []).filter(l => l.toLowerCase().includes("decision") || l.toLowerCase().includes("registered")).length },
                    { id: "execution", label: "Job Runs", count: (swarmState?.orchestratorLogs || []).filter(l => l.toLowerCase().includes("run") || l.toLowerCase().includes("start") || l.toLowerCase().includes("progress") || l.toLowerCase().includes("task")).length },
                    { id: "success", label: "Achievements", count: (swarmState?.orchestratorLogs || []).filter(l => l.toLowerCase().includes("success") || l.toLowerCase().includes("champion") || l.toLowerCase().includes("completed")).length },
                    { id: "errors", label: "Fault Logs", count: (swarmState?.orchestratorLogs || []).filter(l => l.toLowerCase().includes("error") || l.toLowerCase().includes("fail") || l.toLowerCase().includes("crash")).length }
                  ].map(chip => (
                    <button
                      key={chip.id}
                      onClick={() => setLogFilter(chip.id)}
                      className={`px-2 py-0.5 rounded text-[10px] uppercase font-mono font-bold tracking-wider select-none cursor-pointer transition-all border ${
                        logFilter === chip.id
                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                          : "bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:border-zinc-700"
                      }`}
                    >
                      {chip.label} ({chip.count})
                    </button>
                  ))}
                </div>

                {/* Simulated Telemetry Feed screen block */}
                <div className="bg-zinc-925 rounded-lg p-4 max-h-[480px] min-h-[300px] overflow-y-auto space-y-3 font-mono text-[11.5px] leading-relaxed select-text border border-zinc-900 scrollbar-thin">
                  {(!swarmState || (swarmState.orchestratorLogs || []).length === 0) ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-8 text-zinc-505 space-y-2 font-sans">
                      <Terminal size={24} className="text-zinc-600" />
                      <p className="font-bold text-xs text-zinc-400">Telemetry feed inactive</p>
                      <p className="text-[11px] text-zinc-500 max-w-xs leading-normal">
                        Once you boot a new research study swarm, sequential logs representing prompt design, Gemini analysis, worker scheduling, and genetic evolutions will scroll in real-time here.
                      </p>
                    </div>
                  ) : (
                    (() => {
                      const logsToRender = swarmState.orchestratorLogs || [];
                      const filtered = logsToRender.filter((log) => {
                        const text = log.toLowerCase();
                        const searchMatch = text.includes(logSearch.toLowerCase());
                        if (logFilter === "all") return searchMatch;
                        if (logFilter === "prompts") return searchMatch && (text.includes("prompt") || text.includes("gpt"));
                        if (logFilter === "decisions") return searchMatch && (text.includes("decision") || text.includes("config") || text.includes("registered"));
                        if (logFilter === "execution") return searchMatch && (text.includes("run") || text.includes("start") || text.includes("progress") || text.includes("task"));
                        if (logFilter === "success") return searchMatch && (text.includes("success") || text.includes("champion") || text.includes("completed"));
                        if (logFilter === "errors") return searchMatch && (text.includes("error") || text.includes("fail") || text.includes("crash"));
                        return searchMatch;
                      });

                      if (filtered.length === 0) {
                        return (
                          <div className="text-zinc-500 p-4 text-center font-sans">
                            No logs match search parameters.
                          </div>
                        );
                      }

                      return filtered.map((log, idx) => {
                        // Extract timestamp and main message text
                        const matchesStr = log.match(/^\[(.*?)\] (.*)$/);
                        const timestamp = matchesStr ? matchesStr[1] : "";
                        const textBody = matchesStr ? matchesStr[2] : log;

                        // Formatting colors based on prefixes
                        let textClass = "text-zinc-350";
                        if (textBody.startsWith("[SYSTEM BOOT]")) textClass = "text-cyan-400 font-bold";
                        else if (textBody.startsWith("[SYSTEM CONFIG]")) textClass = "text-zinc-400";
                        else if (textBody.startsWith("[ORCHESTRATOR DECISION]")) textClass = "text-amber-300 animate-pulse";
                        else if (textBody.startsWith("[PROMPT STRATEGY]")) textClass = "text-blue-300 bg-blue-950/20 px-1 py-0.5 rounded";
                        else if (textBody.startsWith("[GPT/GEMINI PROMPT SENT]")) textClass = "text-blue-400 font-medium";
                        else if (textBody.startsWith("[ORCHESTRATOR PARSING]")) textClass = "text-fuchsia-400";
                        else if (textBody.startsWith("[AGENT REGISTERED]")) textClass = "text-zinc-350 hover:text-white";
                        else if (textBody.startsWith("[SCHEDULER ACTIVATED]")) textClass = "text-indigo-400 font-bold";
                        else if (textBody.startsWith("[TASK START]")) textClass = "text-yellow-250 border-l border-yellow-500/40 pl-1.5";
                        else if (textBody.startsWith("[PROGRESS UPDATE]")) textClass = "text-zinc-450 ml-4 hover:text-zinc-350";
                        else if (textBody.startsWith("[RUN SUCCESS]")) textClass = "text-emerald-400 font-semibold";
                        else if (textBody.startsWith("[CHAMPION CHANGE]")) textClass = "text-amber-400 font-bold";
                        else if (textBody.startsWith("[STUDY COMPLETED]")) textClass = "text-green-300 font-extrabold text-xs bg-green-950/40 p-1.5 rounded border border-green-900/30";
                        else if (textBody.startsWith("[MUTATION TRIGGER]")) textClass = "text-purple-300 font-bold";
                        else if (textBody.startsWith("[CHILD REGISTERED]")) textClass = "text-purple-400 font-semibold";
                        else if (textBody.startsWith("[COMPILATION COMMAND]")) textClass = "text-blue-300";
                        else if (textBody.startsWith("[COMPILATION SUCCESS]")) textClass = "text-emerald-300";
                        else if (textBody.includes("ERROR") || textBody.includes("CRASH")) textClass = "text-rose-450 font-bold";

                        return (
                          <div key={idx} className="flex gap-2.5 items-start hover:bg-zinc-900/50 py-0.5 px-1 rounded transition-colors group">
                            <span className="text-[9.5px] text-zinc-650 select-none group-hover:text-zinc-500 shrink-0 mt-0.5">
                              {timestamp ? new Date(timestamp).toLocaleTimeString() : `${idx + 1}`}
                            </span>
                            <span className={textClass}>{textBody}</span>
                          </div>
                        );
                      });
                    })()
                  )}
                </div>
              </div>

              {/* Cognitive Prompt Maps and Process Explainers (Right 5-columns) */}
              <div className="lg:col-span-12 xl:col-span-5 space-y-6">
                
                {/* Visualizing Active Google GenAI Managed Agents */}
                <div className="bg-white rounded-xl border border-zinc-200 p-5 shadow-sm space-y-4">
                  <div className="border-b border-zinc-100 pb-2 flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-zinc-900 uppercase tracking-widest font-mono flex items-center gap-1.5">
                        <Sparkles size={14} className="text-amber-500 shrink-0" />
                        Active Managed Agents Fleet
                      </h4>
                      <p className="text-[10px] text-zinc-500 mt-1 leading-normal">
                        Dynamic server-side specialists registered via the <code className="bg-zinc-100 px-1 rounded text-zinc-800">ai.agents</code> endpoint:
                      </p>
                    </div>
                    <span className="text-[8px] bg-emerald-500/10 text-emerald-600 border border-emerald-200 px-1.5 py-0.5 rounded font-mono font-bold uppercase tracking-wider shrink-0">
                      ai.agents.create
                    </span>
                  </div>

                  {(!swarmState?.managedAgents || swarmState.managedAgents.length === 0) ? (
                    <div className="text-center py-6 text-zinc-405 text-[11px] font-mono border border-dashed border-zinc-200 rounded-lg bg-zinc-50 leading-relaxed">
                      No active managed agents registered.<br />
                      Launch research swarm study to register.
                    </div>
                  ) : (
                    <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                      {swarmState.managedAgents.map((agent: any) => (
                        <div key={agent.id} className="border border-zinc-150 p-3 rounded-lg hover:bg-zinc-50 transition-colors space-y-2">
                          <div className="flex items-center justify-between gap-1.5 font-sans">
                            <span className="text-xs font-bold text-zinc-800 flex items-center gap-1.5">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${
                                agent.status === "active" ? "bg-emerald-500 animate-pulse" : "bg-amber-400"
                              }`} />
                              {agent.name}
                            </span>
                            <span className={`text-[8.5px] uppercase font-mono tracking-wider px-1.5 py-0.5 rounded-full border shrink-0 ${
                              agent.status === "active"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-250 animate-pulse"
                                : "bg-amber-50/50 text-amber-700 border-amber-200"
                            }`}>
                              {agent.status === "active" ? "Active Cloud Agent" : "Local Fallback Agent"}
                            </span>
                          </div>
                          
                          <div className="grid grid-cols-2 gap-2 text-[10px] font-mono text-zinc-500 bg-zinc-50 p-2 rounded border border-zinc-100">
                            <div>
                              <span className="text-zinc-400 block uppercase text-[8px]">Agent Resource ID</span>
                              <span className="truncate block font-bold text-zinc-700" title={agent.id}>{agent.id}</span>
                            </div>
                            <div>
                              <span className="text-zinc-400 block uppercase text-[8px]">Role Specialization</span>
                              <span className="truncate block font-bold text-zinc-700">{agent.role}</span>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[8px] uppercase tracking-wider font-semibold text-zinc-400 block">System Instruction Payload</span>
                            <p className="text-[10.5px] text-zinc-650 font-sans leading-relaxed border-l-2 border-zinc-300 pl-2 max-h-16 overflow-y-auto">
                              {agent.systemInstruction}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Visualizing Swarm Agent cognitive reasoning */}
                <div className="bg-white rounded-xl border border-zinc-200 p-5 shadow-sm space-y-4">
                  <div className="border-b border-zinc-100 pb-2">
                    <h4 className="text-xs font-bold text-zinc-900 uppercase tracking-widest font-mono">
                      How Orchestrator Agent Decides Prompts
                    </h4>
                    <p className="text-[10px] text-zinc-500 mt-1 leading-normal">
                      Deep explanations on the dynamic templates sent server-side to coordinate model space search patterns:
                    </p>
                  </div>

                  {/* COGNITIVE MAP 1 */}
                  <div className="space-y-2 border border-zinc-100 p-3 rounded-lg hover:bg-zinc-50 transition-colors">
                    <div className="flex items-center gap-1.5 justify-between">
                      <span className="text-[11px] font-bold text-zinc-800 font-sans flex items-center gap-1">
                        <span className="w-1.5 h-1.5 bg-blue-500 rounded-full shrink-0" />
                        1. Proposer Prompt Strategy
                      </span>
                      <span className="text-[9px] uppercase tracking-wider bg-zinc-100 border border-zinc-200 px-1 rounded font-mono text-zinc-500 shrink-0">
                        At Launch
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 leading-normal">
                      The orchestrator specifies the user's objective, sets boundaries on networks sizes, hyperparameter layers, heads, learning rate, and batch size, then instructs Gemini to propose distinct role-play specialists (e.g. <em>"Dr. LearnRate-Specialist"</em>) with logical ML arguments.
                    </p>
                    <div className="bg-zinc-950 text-blue-300 font-mono text-[9px] p-2 rounded max-h-36 overflow-y-auto leading-relaxed whitespace-pre-wrap select-all shadow-inner border border-zinc-900">
{`You are a Senior Machine Learning Architect directing an autonomous agent research lab.
Your objective: "\${objective}".
Propose exactly \${numAgents} creative specialists with distinct agent roles, unique hypotheses, and customized hyperparameters within constraints.
Return raw structured JSON matching our TypeScript types.`}
                    </div>
                  </div>

                  {/* COGNITIVE MAP 2 */}
                  <div className="space-y-2 border border-zinc-100 p-3 rounded-lg hover:bg-zinc-50 transition-colors">
                    <div className="flex items-center gap-1.5 justify-between">
                      <span className="text-[11px] font-bold text-zinc-800 font-sans flex items-center gap-1">
                        <span className="w-1.5 h-1.5 bg-purple-500 rounded-full shrink-0" />
                        2. Evolutionary Mutator Prompt
                      </span>
                      <span className="text-[9px] uppercase tracking-wider bg-purple-50 border border-purple-150 px-1 rounded font-mono text-purple-700 shrink-0">
                        At Branch & Fork
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 leading-normal">
                      When the user clicks <strong>Fork Lead</strong>, the orchestrator acts as a genetic breeding algorithm, feeding the parent's scores and setup parameters to Gemini to engineer mutated hyperparameter descendants.
                    </p>
                    <div className="bg-zinc-950 text-purple-300 font-mono text-[9px] p-2 rounded max-h-36 overflow-y-auto leading-relaxed whitespace-pre-wrap select-all shadow-inner border border-zinc-900">
{`You are an ML Algorithm. Mutate hyperparameters of a high scoring parent:
- Parent: \${parentId}
- Hyperparameters: \${JSON.stringify(parentHyperparameters)}
- Parent bits/character: \${parentBPC}
Recommend mutated child values to minimize Val Loss further.`}
                    </div>
                  </div>

                  {/* COGNITIVE MAP 3 */}
                  <div className="space-y-2 border border-zinc-100 p-3 rounded-lg hover:bg-zinc-50 transition-colors">
                    <div className="flex items-center gap-1.5 justify-between">
                      <span className="text-[11px] font-bold text-zinc-800 font-sans flex items-center gap-1">
                        <span className="w-1.5 h-1.5 bg-amber-500 rounded-full shrink-0" />
                        3. Hugging Face Card Synthesizer
                      </span>
                      <span className="text-[9px] uppercase tracking-wider bg-amber-50 border border-amber-150 px-1 rounded font-mono text-amber-700 shrink-0">
                        At Compile Card
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 leading-normal">
                      Integrates the genealogical lineage log file with validation scores and the Pareto coordinate system, prompting Gemini to draft a publication-grade YAML model frontmatter.
                    </p>
                    <div className="bg-zinc-950 text-amber-300 font-mono text-[9px] p-2 rounded max-h-36 overflow-y-auto leading-relaxed whitespace-pre-wrap select-all shadow-inner border border-zinc-900">
{`Summarize LLM search study history into professional HF Markdown:
- Lead Candidate: \${championId}
- Total Experiments Deployed: \${exps.length}
- Target Dataset Corpus: \inter_objective`}
                    </div>
                  </div>

                </div>

                {/* Simulated worker logic layout */}
                <div className="bg-zinc-50 rounded-xl border border-zinc-200 p-5 space-y-3 shadow-inner">
                  <h4 className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider font-mono">
                    Sandbox Exec Execution Steps
                  </h4>
                  <ul className="space-y-1.5 text-xs text-zinc-650 leading-relaxed list-decimal list-inside font-sans pl-1">
                    <li>Creates isolated directories under <code className="bg-zinc-200 px-1 rounded text-zinc-800 text-[10px]">./runs/exp_&lt;id&gt;</code> on disk.</li>
                    <li>Writes configuration hyperparameters to <code className="bg-zinc-200 px-1 rounded text-zinc-805 text-[10px]">config.json</code> in the folder.</li>
                    <li>Spawns a background CPU child process running TypeScript module <code className="bg-zinc-205 px-1 rounded text-zinc-805 text-[10px]">runner.ts</code>.</li>
                    <li>Feeds text sequences into validation metrics calculations, exporting coordinates.</li>
                  </ul>
                </div>

              </div>

            </div>
          </div>
        )}

        {/* TAB 3: Discovery Fleet */}
        {activeTab === "fleet" && (
          <div className="space-y-6">
            {!swarmState ? (
              <div className="bg-white rounded-xl border border-zinc-200 p-12 text-center max-w-2xl mx-auto space-y-4">
                <Activity size={32} className="text-zinc-300 mx-auto animate-pulse" />
                <h3 className="text-sm font-bold text-zinc-800">No Swarm History Defined</h3>
                <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-normal">
                  Go to the <strong>Control Room</strong> tab, select your target corpus and objective, and click **Boot Swarm** to see the managed agents, processes, and terminal workspaces!
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-zinc-900 text-zinc-100 p-4 rounded-xl border border-zinc-800 shadow-sm flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold font-mono text-zinc-350">Active Swarm Fleet Overview</h4>
                    <p className="text-[11px] text-zinc-400 mt-1 leading-normal">
                      Each card below represents a separate sandboxed agent process running its own CPU machine learning model training loop.
                    </p>
                  </div>
                  <span className="text-[10px] font-mono bg-zinc-800 px-2 py-1 rounded text-zinc-400">
                    STATUS: {swarmState.status.toUpperCase()}
                  </span>
                </div>
                <FleetView
                  experiments={experimentsList}
                  selectedId={selectedNodeId}
                  onSelectExperiment={setSelectedNodeId}
                />
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Evolution Tree */}
        {activeTab === "tree" && (
          <div className="space-y-6">
            {!swarmState ? (
              <div className="bg-white rounded-xl border border-zinc-200 p-12 text-center max-w-2xl mx-auto space-y-4">
                <GitFork size={32} className="text-zinc-300 mx-auto" />
                <h3 className="text-sm font-bold text-zinc-800">No Linage Models Evaluated</h3>
                <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-normal">
                  Training history is empty. Evolved branches will appear as a connected pedigree tree here as soon as you launch a swarm.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-white rounded-xl border border-zinc-200 p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h4 className="text-xs font-bold text-zinc-800">Genealogical Evolution Pedigree</h4>
                    <p className="text-[11px] text-zinc-500 mt-0.5 leading-normal">
                      Every worker agent represents a child node descending from the initial baseline model. Try selecting nodes or click **Fork Lead Model** in the summary to breed evolved generations!
                    </p>
                  </div>
                </div>
                <ExperimentTree
                  experiments={swarmState.experiments}
                  selectedId={selectedNodeId}
                  onSelectNode={setSelectedNodeId}
                  bestExperimentId={swarmState.bestExperimentId}
                />
              </div>
            )}
          </div>
        )}

        {/* TAB 4: Pareto Efficiency Charts */}
        {activeTab === "pareto" && (
          <div className="space-y-4">
            {!swarmState ? (
              <div className="bg-white rounded-xl border border-zinc-200 p-12 text-center max-w-2xl mx-auto space-y-4">
                <BarChart2 size={32} className="text-zinc-300 mx-auto" />
                <h3 className="text-sm font-bold text-zinc-800">No Pareto Plots Active</h3>
                <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-normal">
                  Pareto efficiency requires complete model evaluations. Launch a research swarm in the Control Room to view accuracy-to-size ratios instantly!
                </p>
              </div>
            ) : (
              <div className="max-w-4xl mx-auto space-y-4">
                <div className="bg-white rounded-xl border border-zinc-200 p-4 shadow-sm">
                  <h4 className="text-xs font-bold text-zinc-800">Pareto Frontier Analysis</h4>
                  <p className="text-[11px] text-zinc-500 mt-1 leading-normal">
                    This chart renders the classic validation loss vs parameter size trade-off. We want to find recipes in the bottom-left corner—indicating high quality bits-per-char compression with minimal parameter count footprint.
                  </p>
                </div>
                <FrontierPlot experiments={experimentsList} bestExperimentId={swarmState.bestExperimentId} />
              </div>
            )}
          </div>
        )}

        {/* TAB 5: Model Lab sandbox & Playground */}
        {activeTab === "sandbox" && (
          <div className="space-y-6">
            {!swarmState ? (
              <div className="bg-white rounded-xl border border-zinc-200 p-12 text-center max-w-2xl mx-auto space-y-4">
                <Layers size={32} className="text-zinc-300 mx-auto" />
                <h3 className="text-sm font-bold text-zinc-800">Sandbox Unloaded</h3>
                <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-normal">
                  Verify trained weights, code diffs, logs, and perform next-letter generation testing within completed agent nodes by running a swarm first.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                
                {/* Visual logs/notes explorer (Left 7-columns) */}
                <div className="lg:col-span-7 space-y-6">
                  {modelCard && (
                    <div className="bg-zinc-950 border border-zinc-900 rounded-xl p-5 shadow-2xl text-zinc-100 font-sans space-y-4">
                      <div className="flex items-center justify-between border-b border-zinc-900 pb-3 select-none">
                        <h3 className="text-sm font-bold flex items-center gap-2">
                          <BookOpenCheck size={18} className="text-amber-500" />
                          Hugging Face Model Card Markdown Output
                        </h3>
                        <button
                          onClick={() => setModelCard("")}
                          className="text-xs bg-zinc-900 hover:bg-zinc-850 hover:text-white text-zinc-400 px-2 py-1 rounded cursor-pointer transition-colors"
                        >
                          Close Card
                        </button>
                      </div>
                      <div className="bg-zinc-900 border border-zinc-950 rounded-lg p-5 max-h-[420px] overflow-y-auto text-xs leading-relaxed font-mono select-text selection:bg-amber-500 selection:text-zinc-950 text-zinc-300 space-y-3 prose prose-invert">
                        <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">
                          {modelCard}
                        </pre>
                      </div>
                    </div>
                  )}

                  <ModelInspector node={selectedNode} baselineNode={baselineNode} />
                </div>

                {/* Inference Generator play-bench (Right 5-columns) */}
                <div className="lg:col-span-5 space-y-6">
                  <Playground
                    completedExperiments={completedExperimentsList}
                    initialSelectedId={selectedNodeId}
                  />

                  {/* Fork / Card compile helper mini-panel */}
                  {swarmState.bestExperimentId && (
                    <div className="bg-white rounded-xl border border-zinc-200 p-5 shadow-sm space-y-4">
                      <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
                        <h4 className="text-xs font-bold text-zinc-850 flex items-center gap-1.5 font-sans">
                          <Award size={15} className="text-amber-500" />
                          Evaluation Actions
                        </h4>
                        <span className="text-[10px] font-mono text-zinc-400">Score champion: {swarmState.experiments[swarmState.bestExperimentId]?.metrics?.weightedScore || 0}</span>
                      </div>
                      
                      <p className="text-[11px] text-zinc-500 leading-normal">
                        Breed next-generation parameters by branching child recipes from the leading champion configuration, or compile details into a publication-ready report!
                      </p>

                      <div className="flex gap-2 text-xs">
                        <button
                          onClick={handleBranchNode}
                          disabled={swarmState.status === "running"}
                          className="flex-1 bg-zinc-50 hover:bg-zinc-100 border border-zinc-200 text-zinc-750 hover:text-zinc-950 font-semibold py-2 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <GitFork size={13} />
                          <span>Fork Lead</span>
                        </button>

                        <button
                          onClick={handleCompileModelCard}
                          disabled={isCompilingCard}
                          className="flex-1 bg-amber-500 hover:bg-amber-450 border border-amber-600 text-zinc-950 font-bold py-2 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {isCompilingCard ? <RefreshCw size={12} className="animate-spin" /> : <FileText size={13} />}
                          <span>Compile HF Card</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

              </div>
            )}
          </div>
        )}

      </main>
    </div>
  );
}

// Extra helper Loader
const Loader2 = ({ className = "" }: { className?: string }) => (
  <svg 
    className={`animate-spin h-3.5 w-3.5 ${className}`} 
    xmlns="http://www.w3.org/2000/svg" 
    fill="none" 
    viewBox="0 0 24 24"
  >
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
  </svg>
);
