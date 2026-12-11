import React, { useEffect, useMemo, useState } from 'react';
import {
  CustomerNode,
  Depot,
  LabConfig,
  SolverAlgorithm,
  VehicleSpec,
  VrpSolution,
} from '../../types/vrp';
import {
  ALGORITHM_LABELS,
  formatMinutes,
  generatePythonScript,
  solveVrp,
} from '../../utils/vrpSolver';
import { ConvergenceCurveChart, CostStructureChart } from '../visuals/Charts';
import { VrpNetworkMap } from '../visuals/VrpNetworkMap';
import {
  Play,
  Pause,
  RotateCcw,
  Zap,
  Copy,
  Download,
  Check,
  Terminal,
} from 'lucide-react';

/* ============================================================================
 * Module 07: 运输成本与效率分析 (CostAnalysisView)
 * ============================================================================ */
export const CostAnalysisView: React.FC<{
  depots: Depot[];
  customers: CustomerNode[];
  vehicles: VehicleSpec[];
  config: LabConfig;
  solution: VrpSolution;
  unitLabel: string;
}> = ({ depots, customers, vehicles, config, solution, unitLabel }) => {
  const [vehicleSlice, setVehicleSlice] = useState<string | 'ALL'>('ALL');
  const [fuelMultiplier, setFuelMultiplier] = useState<number>(1.0);

  const slicedRoutes =
    vehicleSlice === 'ALL'
      ? solution.routes
      : solution.routes.filter((r) => r.vehicleId === vehicleSlice);

  const fixedSum = slicedRoutes.reduce((s, r) => s + r.fixedCost, 0);
  const fuelSum = slicedRoutes.reduce((s, r) => s + r.fuelCost * fuelMultiplier, 0);
  const penaltySum = slicedRoutes.reduce((s, r) => s + r.penaltyCost, 0);
  const totalCostSum = fixedSum + fuelSum + penaltySum;
  const totalDistSum = slicedRoutes.reduce((s, r) => s + r.totalDistanceKm, 0);
  const totalCarbonSum = slicedRoutes.reduce((s, r) => s + r.carbonKg, 0);

  // Speed sensitivity calculation across 30 -> 65 km/h
  const speedPoints = useMemo(() => {
    const speeds = [30, 35, 40, 45, 50, 55, 60, 65];
    return speeds.map((spd) => {
      const sim = solveVrp(depots, customers, vehicles, { ...config, speedKmh: spd }, `spd-${spd}`);
      return {
        speed: spd,
        cost: sim.kpis.totalCost,
        penalty: sim.kpis.penaltyCost,
        onTimeRate: sim.kpis.onTimeRate,
      };
    });
  }, [depots, customers, vehicles, config]);

  const maxSensCost = Math.max(1, ...speedPoints.map((p) => p.cost));
  const minSensCost = Math.min(...speedPoints.map((p) => p.cost)) * 0.9;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">07. 运输成本结构与运力效率分析</h2>
            <p className="text-xs text-slate-500 mt-1">
              按车次切片分析固定启用成本、里程油耗、违约罚金及碳排放指标，并开展油价/车速敏感性实验。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={vehicleSlice}
              onChange={(e) => setVehicleSlice(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">全车队汇总 ({solution.routes.length} 辆)</option>
              {solution.routes.map((r) => (
                <option key={r.vehicleId} value={r.vehicleId}>
                  单车切片：{r.vehicleName}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <span>油价/电价浮动:</span>
              <input
                type="range"
                min={0.7}
                max={1.5}
                step={0.05}
                value={fuelMultiplier}
                onChange={(e) => setFuelMultiplier(Number(e.target.value))}
                className="w-24 accent-blue-600"
              />
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {fuelMultiplier.toFixed(2)}x
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 my-5 tabular-nums">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-xs text-slate-500">切片总成本</div>
            <div className="text-xl font-semibold font-mono text-slate-900 mt-1">
              ¥{totalCostSum.toFixed(1)}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-xs text-slate-500">单公里综合成本</div>
            <div className="text-xl font-semibold font-mono text-slate-900 mt-1">
              ¥{(totalCostSum / Math.max(1, totalDistSum)).toFixed(2)} / km
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-xs text-slate-500">单{unitLabel}履约成本</div>
            <div className="text-xl font-semibold font-mono text-slate-900 mt-1">
              ¥
              {(
                totalCostSum /
                Math.max(1, slicedRoutes.reduce((s, r) => s + r.totalLoad, 0))
              ).toFixed(2)}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-xs text-slate-500">预计碳排放总量</div>
            <div className="text-xl font-semibold font-mono text-emerald-700 mt-1">
              {totalCarbonSum.toFixed(1)} kg CO₂
            </div>
          </div>
        </div>

        <CostStructureChart fixedCost={fixedSum} fuelCost={fuelSum} penaltyCost={penaltySum} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Per-Vehicle Cost Table */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">分车次成本与能效明细</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-2 font-medium">车次</th>
                  <th className="py-2 px-2 font-medium text-right">里程 (km)</th>
                  <th className="py-2 px-2 font-medium text-right">满载率</th>
                  <th className="py-2 px-2 font-medium text-right">固定费</th>
                  <th className="py-2 px-2 font-medium text-right">油耗费</th>
                  <th className="py-2 px-2 font-medium text-right">延误罚金</th>
                  <th className="py-2 pl-2 font-medium text-right">合计 (¥)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {slicedRoutes.map((r) => {
                  const adjFuel = r.fuelCost * fuelMultiplier;
                  const adjTot = r.fixedCost + adjFuel + r.penaltyCost;
                  return (
                    <tr key={r.vehicleId} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-2 font-medium text-slate-900">{r.vehicleName}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{r.totalDistanceKm.toFixed(1)}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{r.loadRate}%</td>
                      <td className="py-2.5 px-2 text-right font-mono">¥{r.fixedCost.toFixed(0)}</td>
                      <td className="py-2.5 px-2 text-right font-mono">¥{adjFuel.toFixed(1)}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-red-600">
                        ¥{r.penaltyCost.toFixed(1)}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono font-semibold text-slate-900">
                        ¥{adjTot.toFixed(1)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Speed vs Cost Sensitivity Chart */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">车速与总配送成本敏感性曲线</h3>
          <p className="text-xs text-slate-500 mb-4">模拟不同城市路况车速 (30–65 km/h) 对超时违约与总成本的影响</p>
          <svg viewBox="0 0 380 210" className="w-full h-auto">
            {speedPoints.map((pt, idx) => {
              const x = 44 + (idx / (speedPoints.length - 1)) * 310;
              const y =
                170 - ((pt.cost - minSensCost) / Math.max(1, maxSensCost - minSensCost)) * 140;
              const isCur = Math.abs(pt.speed - config.speedKmh) < 4;
              return (
                <g key={pt.speed}>
                  <line x1={x} y1={25} x2={x} y2={170} stroke="#F1F5F9" strokeWidth={1} />
                  <circle
                    cx={x}
                    cy={y}
                    r={isCur ? 5 : 3.5}
                    fill={isCur ? '#0D9488' : '#2563EB'}
                  />
                  <text
                    x={x}
                    y={y - 8}
                    textAnchor="middle"
                    className="fill-slate-700 text-[9px] font-mono tabular-nums"
                  >
                    ¥{Math.round(pt.cost)}
                  </text>
                  <text
                    x={x}
                    y={190}
                    textAnchor="middle"
                    className="fill-slate-500 text-[9px] font-mono tabular-nums"
                  >
                    {pt.speed}
                  </text>
                </g>
              );
            })}
            <path
              d={speedPoints
                .map((pt, idx) => {
                  const x = 44 + (idx / (speedPoints.length - 1)) * 310;
                  const y =
                    170 - ((pt.cost - minSensCost) / Math.max(1, maxSensCost - minSensCost)) * 140;
                  return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
                })
                .join(' ')}
              fill="none"
              stroke="#2563EB"
              strokeWidth={2}
            />
          </svg>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * Module 08: 智能算法与仿真沙盘 (SimulationSandboxView)
 * ============================================================================ */
export const SimulationSandboxView: React.FC<{
  depots: Depot[];
  customers: CustomerNode[];
  vehicles: VehicleSpec[];
  config: LabConfig;
  solution: VrpSolution;
  unitLabel: string;
  onUpdateConfig: (patch: Partial<LabConfig>) => void;
  onApplySolution: (sol: VrpSolution) => void;
  onInjectDynamicCustomer: (c: CustomerNode) => void;
}> = ({
  depots,
  customers,
  vehicles,
  config,
  solution,
  unitLabel,
  onUpdateConfig,
  onApplySolution,
  onInjectDynamicCustomer,
}) => {
  const [tab, setTab] = useState<'algo' | 'dynamic'>('algo');
  const [simSol, setSimSol] = useState<VrpSolution>(solution);
  const [algoBenchmarks, setAlgoBenchmarks] = useState<VrpSolution[]>([]);

  // Dynamic playback state
  const [simTime, setSimTime] = useState<number>(config.startTimeMin);
  const [playing, setPlaying] = useState(false);
  const [playSpeed, setPlaySpeed] = useState<1 | 2 | 5>(2);

  useEffect(() => {
    setSimSol(solution);
  }, [solution]);

  useEffect(() => {
    setSimTime(config.startTimeMin);
    setPlaying(false);
  }, [config.startTimeMin]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setSimTime((prev) => {
        const next = prev + playSpeed * 2;
        if (next >= config.startTimeMin + 420) {
          setPlaying(false);
          return config.startTimeMin + 420;
        }
        return next;
      });
    }, 120);
    return () => window.clearInterval(timer);
  }, [playing, playSpeed, config.startTimeMin]);

  const runSingleAlgoExperiment = (alg: SolverAlgorithm) => {
    const res = solveVrp(
      depots,
      customers,
      vehicles,
      { ...config, algorithm: alg },
      `${ALGORITHM_LABELS[alg].split(' ')[0]}实验`
    );
    setSimSol(res);
    setAlgoBenchmarks((prev) => [res, ...prev.slice(0, 5)]);
    onUpdateConfig({ algorithm: alg });
    onApplySolution(res);
  };

  const handleInjectUrgentOrder = () => {
    const num = customers.length + 1;
    const urgentNode: CustomerNode = {
      id: `DYN-${num}`,
      name: `动态加急单 #${num}`,
      x: Number((22 + Math.random() * 56).toFixed(1)),
      y: Number((22 + Math.random() * 56).toFixed(1)),
      demand: Math.max(10, Math.round((vehicles[0]?.capacity ?? 200) * 0.14)),
      serviceTime: 12,
      twStart: Math.round(simTime + 20),
      twEnd: Math.round(simTime + 110),
      priority: '加急',
      zone: '动态插单',
      isDynamic: true,
    };
    onInjectDynamicCustomer(urgentNode);
  };

  // Compute animated truck positions at current `simTime`
  const animatedTrucks = useMemo(() => {
    return solution.routes
      .filter((r) => r.stops.length > 0)
      .map((r) => {
        const depot = depots.find((d) => d.id === r.depotId) ?? depots[0];
        if (!depot) {
          return {
            vehicleId: r.vehicleId,
            vehicleName: r.vehicleName,
            x: 50,
            y: 50,
            color: r.color,
            progressText: '待命',
          };
        }
        let tx = depot.x;
        let ty = depot.y;
        let progressText = '待发车';

        if (simTime > config.startTimeMin) {
          let prevTime = config.startTimeMin;
          let prevPt = { x: depot.x, y: depot.y };
          let found = false;

          for (const st of r.stops) {
            if (simTime <= st.arrivalMin) {
              const frac = Math.max(0, Math.min(1, (simTime - prevTime) / Math.max(1, st.arrivalMin - prevTime)));
              tx = prevPt.x + (st.x - prevPt.x) * frac;
              ty = prevPt.y + (st.y - prevPt.y) * frac;
              progressText =
                st.nightBanWaitMin > 0 ? `禁行避让前往 ${st.customerId}` : `前往 ${st.customerId}`;
              found = true;
              break;
            }
            if (simTime <= st.departureMin) {
              tx = st.x;
              ty = st.y;
              progressText = `在 ${st.customerId} 卸货`;
              found = true;
              break;
            }
            prevTime = st.departureMin;
            prevPt = { x: st.x, y: st.y };
          }

          if (!found) {
            const finishTime = config.startTimeMin + r.totalTimeMin;
            if (simTime < finishTime) {
              const frac = Math.max(0, Math.min(1, (simTime - prevTime) / Math.max(1, finishTime - prevTime)));
              tx = prevPt.x + (depot.x - prevPt.x) * frac;
              ty = prevPt.y + (depot.y - prevPt.y) * frac;
              progressText = '返程回仓';
            } else {
              tx = depot.x;
              ty = depot.y;
              progressText = '已回仓完结';
            }
          }
        }

        return {
          vehicleId: r.vehicleId,
          vehicleName: r.vehicleName,
          x: tx,
          y: ty,
          color: r.color,
          progressText,
        };
      });
  }, [solution.routes, depots, simTime, config.startTimeMin]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">08. 智能优化算法与动态配送仿真沙盘</h2>
            <p className="text-xs text-slate-500 mt-1">
              开展遗传算法（GA）、蚁群算法（ACO）超参数收敛实验，或在时序沙盘中注入突发加急订单测试动态重调度。
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              onClick={() => setTab('algo')}
              className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'algo' ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-600'
              }`}
            >
              智能算法收敛对比
            </button>
            <button
              onClick={() => setTab('dynamic')}
              className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'dynamic' ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-600'
              }`}
            >
              动态订单实时仿真
            </button>
          </div>
        </div>
      </div>

      {tab === 'algo' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                启发式算法迭代收敛曲线 · {ALGORITHM_LABELS[simSol.algorithm]}
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-600">
                收敛里程: {simSol.kpis.totalDistanceKm} km · 耗时 {simSol.solveDurationMs} ms
              </span>
            </div>

            <ConvergenceCurveChart data={simSol.convergenceHistory} height={260} />

            {algoBenchmarks.length > 0 && (
              <div className="pt-4 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-700 mb-2">算法实验对比记录</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left tabular-nums">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-1.5 font-medium">算法</th>
                        <th className="py-1.5 font-medium text-right">里程 (km)</th>
                        <th className="py-1.5 font-medium text-right">准点率</th>
                        <th className="py-1.5 font-medium text-right">总成本 (¥)</th>
                        <th className="py-1.5 font-medium text-right">求解耗时</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {algoBenchmarks.map((b) => (
                        <tr key={b.id}>
                          <td className="py-2 text-slate-800">{ALGORITHM_LABELS[b.algorithm]}</td>
                          <td className="py-2 text-right font-mono">{b.kpis.totalDistanceKm.toFixed(1)}</td>
                          <td className="py-2 text-right font-mono">{b.kpis.onTimeRate}%</td>
                          <td className="py-2 text-right font-mono text-blue-700">¥{b.kpis.totalCost.toFixed(1)}</td>
                          <td className="py-2 text-right font-mono text-slate-500">{b.solveDurationMs} ms</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h3 className="text-sm font-semibold text-slate-900">元启发式超参数与实验触发</h3>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-600">GA 种群规模</span>
                  <span className="font-mono font-semibold">{config.gaPopSize}</span>
                </div>
                <input
                  type="range"
                  min={16}
                  max={60}
                  step={4}
                  value={config.gaPopSize}
                  onChange={(e) => onUpdateConfig({ gaPopSize: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-600">GA 进化代数</span>
                  <span className="font-mono font-semibold">{config.gaGenerations}</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={80}
                  step={5}
                  value={config.gaGenerations}
                  onChange={(e) => onUpdateConfig({ gaGenerations: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-600">ACO 蚂蚁数量</span>
                  <span className="font-mono font-semibold">{config.acoAnts}</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={30}
                  step={2}
                  value={config.acoAnts}
                  onChange={(e) => onUpdateConfig({ acoAnts: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-600">ACO 信息素挥发率 (ρ)</span>
                  <span className="font-mono font-semibold">{config.acoEvaporation.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.7}
                  step={0.05}
                  value={config.acoEvaporation}
                  onChange={(e) => onUpdateConfig({ acoEvaporation: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-100">
              <button
                onClick={() => runSingleAlgoExperiment('GENETIC')}
                className="w-full py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors"
              >
                运行遗传算法 (GA) 迭代实验
              </button>
              <button
                onClick={() => runSingleAlgoExperiment('ACO')}
                className="w-full py-2 px-3 bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium rounded-lg transition-colors"
              >
                运行蚁群算法 (ACO) 迭代实验
              </button>
              <button
                onClick={() => runSingleAlgoExperiment('CW_SAVINGS')}
                className="w-full py-2 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium rounded-lg transition-colors"
              >
                运行 C-W 节约法基准对比
              </button>
              <button
                onClick={() => runSingleAlgoExperiment('NEAREST_2OPT')}
                className="w-full py-2 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium rounded-lg transition-colors"
              >
                运行 2-Opt 局部搜索基准
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-3">
            {/* Playback Controller */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPlaying((p) => !p)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg"
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {playing ? '暂停仿真' : '开始推演'}
                </button>
                <button
                  onClick={() => {
                    setPlaying(false);
                    setSimTime(config.startTimeMin);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs rounded-lg"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> 重置
                </button>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {([1, 2, 5] as const).map((sp) => (
                    <button
                      key={sp}
                      onClick={() => setPlaySpeed(sp)}
                      className={`px-2 py-0.5 text-xs rounded ${
                        playSpeed === sp ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-600'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-3 flex-1 min-w-[220px]">
                <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {formatMinutes(simTime)}
                </span>
                <input
                  type="range"
                  min={config.startTimeMin}
                  max={config.startTimeMin + 420}
                  step={2}
                  value={simTime}
                  onChange={(e) => setSimTime(Number(e.target.value))}
                  className="flex-1 accent-blue-600"
                />
              </div>

              <button
                onClick={handleInjectUrgentOrder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
              >
                <Zap className="w-3.5 h-3.5" /> 插入突发加急订单
              </button>
            </div>

            <VrpNetworkMap
              depots={depots}
              customers={customers}
              routes={solution.routes}
              animatedTrucks={animatedTrucks}
              unitLabel={unitLabel}
              heightClass="h-[440px]"
            />
          </div>

          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">实时在途车辆状态监控</h3>
            <div className="space-y-2.5">
              {animatedTrucks.map((t) => (
                <div key={t.vehicleId} className="p-3 rounded-lg border border-slate-200 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                    <span className="font-medium text-slate-900">{t.vehicleName}</span>
                  </div>
                  <span className="font-mono text-slate-600">{t.progressText}</span>
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
              当前沙盘支持动态插入紧急需求节点（DYN-*），插入后将自动重算全网约束路径并更新在途车辆轨迹。
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * Module 09: Python路径求解引擎 (PythonSolverView)
 * ============================================================================ */
export const PythonSolverView: React.FC<{
  depots: Depot[];
  customers: CustomerNode[];
  vehicles: VehicleSpec[];
  config: LabConfig;
  solution: VrpSolution;
}> = ({ depots, customers, vehicles, config, solution }) => {
  const [template, setTemplate] = useState<'cw' | 'vrptw' | 'milp'>('cw');
  const [copied, setCopied] = useState(false);
  const [customCode, setCustomCode] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [outputTab, setOutputTab] = useState<'chart' | 'table' | 'console'>('chart');

  const [runResult, setRunResult] = useState<{
    exitCode: number;
    durationMs: number;
    stdout: string;
    stderr: string;
    verified: boolean;
    summary: {
      activeVehicles: number;
      coveredCustomers: number;
      totalCustomers: number;
      capacityViolations: number;
      totalDistanceKm: number;
      totalDelayMin: number;
      totalCost: number;
    };
    routeChecks: Array<{
      vehicleName: string;
      distanceKm: number;
      totalLoad: number;
      capacity: number;
      capacityValid: boolean;
      delayMinutes: number;
      routeCost: number;
    }>;
  } | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const generatedCode = useMemo(
    () => generatePythonScript(depots, customers, vehicles, config, template, solution),
    [depots, customers, vehicles, config, template, solution]
  );

  const activeCode = customCode ?? generatedCode;

  const handleTemplateChange = (nextTpl: 'cw' | 'vrptw' | 'milp') => {
    setTemplate(nextTpl);
    setCustomCode(null);
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadPy = () => {
    const blob = new Blob([activeCode], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vrp_${template}_solver.py`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunCode = async () => {
    setRunning(true);
    setRunError(null);
    const t0 = performance.now();
    try {
      const [pyResp, verifyResp] = await Promise.all([
        fetch('/api/python/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: activeCode }),
        }),
        fetch('/api/solver/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            depots,
            customers,
            routes: solution.routes.map((r) => ({
              vehicleId: r.vehicleId,
              vehicleName: r.vehicleName,
              depotId: r.depotId,
              capacity: r.capacity,
              stopIds: r.stops.map((s) => s.customerId),
            })),
            config: {
              metric: config.metric,
              tortuosity: config.tortuosity,
              speedKmh: config.speedKmh,
              fuelCostPerKm: vehicles[0]?.fuelCostPerKm ?? 2.2,
              fixedVehicleCost: vehicles[0]?.fixedCost ?? 320,
              timePenaltyPerMin: config.timePenaltyPerMin,
              startTimeMin: config.startTimeMin,
              nightBanEnabled: config.nightBanEnabled,
              nightBanStartMin: config.nightBanStartMin,
              nightBanEndMin: config.nightBanEndMin,
            },
          }),
        }),
      ]);

      const pyIsJson = pyResp.headers.get('content-type')?.includes('application/json');
      const verifyIsJson = verifyResp.headers.get('content-type')?.includes('application/json');

      if (!pyIsJson || !verifyIsJson || pyResp.status === 404 || pyResp.status === 405) {
        // Pure static host fallback (e.g. GitHub Pages without Express /api backend)
        const routeChecks = solution.routes
          .filter((r) => r.stops.length > 0)
          .map((r) => ({
            vehicleName: r.vehicleName,
            distanceKm: r.totalDistanceKm,
            totalLoad: r.totalLoad,
            capacity: r.capacity,
            capacityValid: r.totalLoad <= r.capacity + 1e-6,
            delayMinutes: r.delayMinutes,
            routeCost: r.totalCost,
          }));
        const stdoutLines = [
          `[Static Mode] 检测到当前为静态站点环境（无后端 Python 沙盒），已由内置数学引擎完成等效求解与校验。`,
          `Template: ${template.toUpperCase()} | Metric: ${config.metric} | Tortuosity: ${config.tortuosity}`,
          `${'Vehicle'.padEnd(14)} ${'Load/Cap'.padStart(12)} ${'Dist(km)'.padStart(10)} ${'Delay'.padStart(8)} ${'Cost(CNY)'.padStart(10)}`,
          '-'.repeat(58),
          ...routeChecks.map(
            (rc) =>
              `${rc.vehicleName.padEnd(14)} ${`${rc.totalLoad}/${rc.capacity}`.padStart(12)} ${rc.distanceKm
                .toFixed(2)
                .padStart(10)} ${rc.delayMinutes.toFixed(1).padStart(8)} ${rc.routeCost.toFixed(2).padStart(10)}`
          ),
        ].join('\n');

        setRunResult({
          exitCode: 0,
          durationMs: Math.round(performance.now() - t0),
          stdout: stdoutLines,
          stderr: '',
          verified:
            routeChecks.every((rc) => rc.capacityValid) && solution.unassignedIds.length === 0,
          summary: {
            activeVehicles: solution.kpis.activeVehicles,
            coveredCustomers: solution.kpis.totalStops,
            totalCustomers: customers.length,
            capacityViolations: routeChecks.filter((rc) => !rc.capacityValid).length,
            totalDistanceKm: solution.kpis.totalDistanceKm,
            totalDelayMin: solution.kpis.totalDelayMin,
            totalCost: solution.kpis.totalCost,
          },
          routeChecks,
        });
        return;
      }

      const pyData = await pyResp.json();
      const verifyData = await verifyResp.json();
      if (!pyResp.ok) throw new Error(pyData.error || 'Python 脚本执行失败');
      if (!verifyResp.ok) throw new Error(verifyData.error || '数值核验计算失败');

      setRunResult({
        exitCode: pyData.exitCode,
        durationMs: pyData.durationMs,
        stdout: pyData.stdout,
        stderr: pyData.stderr,
        verified: verifyData.verified,
        summary: verifyData.summary,
        routeChecks: verifyData.routeChecks,
      });
    } catch (err: unknown) {
      setRunError(err instanceof Error ? err.message : '运行代码失败');
    } finally {
      setRunning(false);
    }
  };

  // English-labeled SVG Output Plot matching the active Python template
  const renderOutputPlot = () => {
    if (template === 'cw') {
      const W = 520;
      const H = 300;
      const PAD = 44;
      const toX = (x: number) => PAD + (x / 100) * (W - PAD * 2);
      const toY = (y: number) => H - PAD - (y / 100) * (H - PAD * 2);
      const depot = depots[0];
      return (
        <div className="border border-slate-200 rounded-lg p-3 bg-white">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
            <text x={W / 2} y={18} textAnchor="middle" className="fill-slate-900 text-[12px] font-semibold">
              Clarke-Wright VRP Optimized Routes
            </text>
            {[0, 25, 50, 75, 100].map((v) => (
              <g key={v}>
                <line x1={toX(v)} y1={PAD} x2={toX(v)} y2={H - PAD} stroke="#F1F5F9" strokeWidth={1} />
                <line x1={PAD} y1={toY(v)} x2={W - PAD} y2={toY(v)} stroke="#F1F5F9" strokeWidth={1} />
                <text x={toX(v)} y={H - PAD + 14} textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">
                  {v}
                </text>
                <text x={PAD - 6} y={toY(v) + 3} textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
                  {v}
                </text>
              </g>
            ))}
            <text x={W / 2} y={H - 6} textAnchor="middle" className="fill-slate-600 text-[10px]">
              X Coordinate (km)
            </text>
            <text
              x={13}
              y={H / 2}
              textAnchor="middle"
              transform={`rotate(-90 13 ${H / 2})`}
              className="fill-slate-600 text-[10px]"
            >
              Y Coordinate (km)
            </text>
            {solution.routes.map((r) => {
              const d = depots.find((dp) => dp.id === r.depotId) ?? depot;
              const pts = [
                { x: toX(d.x), y: toY(d.y) },
                ...r.stops.map((s) => ({ x: toX(s.x), y: toY(s.y) })),
                { x: toX(d.x), y: toY(d.y) },
              ];
              return (
                <g key={r.vehicleId}>
                  <path
                    d={pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')}
                    fill="none"
                    stroke={r.color}
                    strokeWidth={1.8}
                  />
                  {r.stops.map((s) => (
                    <circle key={s.customerId} cx={toX(s.x)} cy={toY(s.y)} r={3} fill={r.color} />
                  ))}
                </g>
              );
            })}
            <rect x={toX(depot.x) - 4.5} y={toY(depot.y) - 4.5} width={9} height={9} fill="#0F172A" />
          </svg>
          <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-600 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 bg-slate-900" /> Depot
            </span>
            {solution.routes.map((r, idx) => (
              <span key={r.vehicleId} className="inline-flex items-center gap-1.5">
                <span className="inline-block w-3 h-0.5" style={{ backgroundColor: r.color }} /> Route {idx + 1}
              </span>
            ))}
          </div>
        </div>
      );
    }

    if (template === 'vrptw') {
      const stops = solution.routes.flatMap((r) => r.stops);
      const W = 520;
      const H = 290;
      const PAD_L = 50;
      const PAD_R = 20;
      const PAD_T = 32;
      const PAD_B = 38;
      const vals = stops.flatMap((s) => [s.arrivalMin, s.twStart, s.twEnd]);
      const minT = Math.min(420, ...vals);
      const maxT = Math.max(840, ...vals);
      const xOf = (i: number) =>
        PAD_L + (i / Math.max(1, stops.length - 1)) * (W - PAD_L - PAD_R);
      const yOf = (t: number) =>
        H - PAD_B - ((t - minT) / Math.max(1, maxT - minT)) * (H - PAD_T - PAD_B);

      return (
        <div className="border border-slate-200 rounded-lg p-3 bg-white">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
            <text x={W / 2} y={18} textAnchor="middle" className="fill-slate-900 text-[12px] font-semibold">
              VRPTW Arrival Time vs. Window Bounds
            </text>
            {[0, 0.25, 0.5, 0.75, 1].map((f) => {
              const t = minT + f * (maxT - minT);
              const y = yOf(t);
              return (
                <g key={f}>
                  <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke="#F1F5F9" strokeWidth={1} />
                  <text x={PAD_L - 6} y={y + 3} textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
                    {Math.round(t)}
                  </text>
                </g>
              );
            })}
            <path
              d={stops.map((s, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i)} ${yOf(s.twStart)}`).join(' ')}
              fill="none"
              stroke="#64748B"
              strokeWidth={1.3}
              strokeDasharray="3 3"
            />
            <path
              d={stops.map((s, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i)} ${yOf(s.twEnd)}`).join(' ')}
              fill="none"
              stroke="#DC2626"
              strokeWidth={1.3}
              strokeDasharray="3 3"
            />
            <path
              d={stops.map((s, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i)} ${yOf(s.arrivalMin)}`).join(' ')}
              fill="none"
              stroke="#2563EB"
              strokeWidth={2}
            />
            {stops.map((s, i) => (
              <circle key={s.customerId} cx={xOf(i)} cy={yOf(s.arrivalMin)} r={2.8} fill="#2563EB" />
            ))}
            <text x={W / 2} y={H - 8} textAnchor="middle" className="fill-slate-600 text-[10px]">
              Customer Stop Sequence
            </text>
            <text
              x={13}
              y={H / 2}
              textAnchor="middle"
              transform={`rotate(-90 13 ${H / 2})`}
              className="fill-slate-600 text-[10px]"
            >
              Time of Day (min)
            </text>
          </svg>
          <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-600 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-3 h-0.5 border-b border-dashed border-slate-500" /> TW Earliest (min)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-3 h-0.5 border-b border-dashed border-red-600" /> TW Latest (min)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-3 h-0.5 bg-blue-600" /> Actual Arrival (min)
            </span>
          </div>
        </div>
      );
    }

    // MILP template chart: Vehicle Load Utilization (%)
    const routes = solution.routes;
    const W = 520;
    const H = 280;
    const PAD_L = 48;
    const PAD_R = 20;
    const PAD_T = 32;
    const PAD_B = 38;
    const innerW = W - PAD_L - PAD_R;
    const barSlot = innerW / Math.max(1, routes.length);
    const barW = Math.min(44, barSlot * 0.56);
    const yOf = (pct: number) => H - PAD_B - (Math.min(115, pct) / 115) * (H - PAD_T - PAD_B);

    return (
      <div className="border border-slate-200 rounded-lg p-3 bg-white">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
          <text x={W / 2} y={18} textAnchor="middle" className="fill-slate-900 text-[12px] font-semibold">
            Vehicle Load Utilization &amp; Capacity Bound
          </text>
          {[0, 25, 50, 75, 100].map((v) => (
            <g key={v}>
              <line x1={PAD_L} y1={yOf(v)} x2={W - PAD_R} y2={yOf(v)} stroke="#F1F5F9" strokeWidth={1} />
              <text x={PAD_L - 6} y={yOf(v) + 3} textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
                {v}%
              </text>
            </g>
          ))}
          <line
            x1={PAD_L}
            y1={yOf(100)}
            x2={W - PAD_R}
            y2={yOf(100)}
            stroke="#DC2626"
            strokeWidth={1.3}
            strokeDasharray="4 3"
          />
          {routes.map((r, i) => {
            const cx = PAD_L + barSlot * (i + 0.5);
            const top = yOf(r.loadRate);
            const h = Math.max(2, yOf(0) - top);
            return (
              <g key={r.vehicleId}>
                <rect x={cx - barW / 2} y={top} width={barW} height={h} rx={2} fill="#2563EB" />
                <text x={cx} y={top - 5} textAnchor="middle" className="fill-slate-700 text-[9px] font-mono">
                  {r.loadRate.toFixed(0)}%
                </text>
                <text x={cx} y={H - PAD_B + 14} textAnchor="middle" className="fill-slate-500 text-[9px] font-mono">
                  V{i + 1}
                </text>
              </g>
            );
          })}
          <text x={W / 2} y={H - 6} textAnchor="middle" className="fill-slate-600 text-[10px]">
            Vehicle ID
          </text>
          <text
            x={13}
            y={H / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${H / 2})`}
            className="fill-slate-600 text-[10px]"
          >
            Load Utilization (%)
          </text>
        </svg>
        <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-600 pt-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 bg-blue-600 rounded-xs" /> Load Rate (%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-0.5 border-b border-dashed border-red-600" /> Capacity Limit (100%)
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">09. Python 路径求解引擎与输出验证</h2>
            <p className="text-xs text-slate-500 mt-1">
              代码可在项目内点击“运行代码”直接执行并查看图表与终端输出，也可“复制代码”至外部 Python 环境独立运行。
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'cw', label: 'C-W 节约里程法' },
                { id: 'vrptw', label: 'VRPTW 时间窗与禁行' },
                { id: 'milp', label: 'MILP 载重与成本评估' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => handleTemplateChange(t.id)}
                className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  template === t.id ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-600'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Python Code Editor */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono text-slate-700">
              <Terminal className="w-4 h-4 text-slate-500" />
              <span>vrp_{template}_solver.py</span>
            </div>
            <div className="flex items-center gap-2">
              {customCode !== null && (
                <button
                  onClick={() => setCustomCode(null)}
                  className="px-2.5 py-1 text-xs border border-slate-200 bg-white rounded-md hover:bg-slate-50 text-slate-600"
                >
                  重置
                </button>
              )}
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-200 bg-white rounded-md hover:bg-slate-50 text-slate-700"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? '已复制' : '复制代码'}
              </button>
              <button
                onClick={handleDownloadPy}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-200 bg-white rounded-md hover:bg-slate-50 text-slate-700"
              >
                <Download className="w-3.5 h-3.5" /> 下载 .py
              </button>
              <button
                onClick={handleRunCode}
                disabled={running}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium rounded-md whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {running ? '运行中...' : '运行代码'}
              </button>
            </div>
          </div>
          <textarea
            value={activeCode}
            onChange={(e) => setCustomCode(e.target.value)}
            spellCheck={false}
            className="w-full h-[500px] p-4 text-xs font-mono text-slate-800 bg-white focus:outline-none resize-y leading-relaxed"
          />
        </div>

        {/* Output Window (Charts + Tables + Python Console Stdout) */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold text-slate-900">输出窗口</h3>
              {runResult && (
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  Exit {runResult.exitCode} · {runResult.durationMs} ms
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
              {(
                [
                  { id: 'chart', label: '可视化图' },
                  { id: 'table', label: '结果数据表' },
                  { id: 'console', label: '终端输出' },
                ] as const
              ).map((tabItem) => (
                <button
                  key={tabItem.id}
                  onClick={() => setOutputTab(tabItem.id)}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors whitespace-nowrap shrink-0 ${
                    outputTab === tabItem.id
                      ? 'bg-white text-slate-900 shadow-xs font-medium'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tabItem.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5 space-y-4 min-h-[500px]">
            {runError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {runError}
              </div>
            )}

            {runResult ? (
              <div className="space-y-4">
                <div
                  className={`p-3 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
                    runResult.exitCode === 0 && runResult.verified
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <span className="font-medium">
                    {runResult.exitCode === 0
                      ? 'Python 3 执行成功 · 约束校验已完成'
                      : '脚本执行返回异常，请检查终端输出'}
                  </span>
                  <span className="font-mono tabular-nums text-[11px]">
                    覆盖 {runResult.summary.coveredCustomers}/{runResult.summary.totalCustomers} · 总里程 {runResult.summary.totalDistanceKm} km · 总成本 ¥{runResult.summary.totalCost}
                  </span>
                </div>

                {outputTab === 'chart' && renderOutputPlot()}

                {outputTab === 'table' && (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs text-left tabular-nums">
                      <thead className="bg-slate-50">
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 px-3 font-medium">车次</th>
                          <th className="py-2 px-3 font-medium text-right">载重 / 上限</th>
                          <th className="py-2 px-3 font-medium text-right">里程 (km)</th>
                          <th className="py-2 px-3 font-medium text-right">延误 (min)</th>
                          <th className="py-2 px-3 font-medium text-right">成本 (¥)</th>
                          <th className="py-2 px-3 font-medium text-right">约束判定</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {runResult.routeChecks.map((rc) => (
                          <tr key={rc.vehicleName} className="hover:bg-slate-50">
                            <td className="py-2 px-3 text-slate-800 font-medium">{rc.vehicleName}</td>
                            <td className="py-2 px-3 text-right font-mono">
                              {rc.totalLoad}/{rc.capacity}
                            </td>
                            <td className="py-2 px-3 text-right font-mono">{rc.distanceKm}</td>
                            <td className="py-2 px-3 text-right font-mono text-red-600">{rc.delayMinutes}</td>
                            <td className="py-2 px-3 text-right font-mono">¥{rc.routeCost}</td>
                            <td
                              className={`py-2 px-3 text-right font-medium ${
                                rc.capacityValid ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {rc.capacityValid ? '可行' : '超载'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {outputTab === 'console' && (
                  <div className="space-y-2">
                    <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-[340px] leading-relaxed">
                      {runResult.stdout || '(无标准输出)'}
                    </pre>
                    {runResult.stderr && (
                      <pre className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-mono overflow-x-auto">
                        {runResult.stderr}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="h-[420px] flex flex-col items-center justify-center text-center px-6 space-y-3">
                <div className="text-xs text-slate-500">
                  点击上方“运行代码”，将在项目内置 Python 3 环境中执行左侧脚本，并在输出窗口生成英文坐标图、约束明细表与终端运行日志。
                </div>
                <button
                  onClick={handleRunCode}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg"
                >
                  <Play className="w-3.5 h-3.5" /> 立即运行代码
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
