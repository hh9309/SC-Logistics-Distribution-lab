import React, { useEffect, useState } from 'react';
import {
  CustomerNode,
  Depot,
  LabConfig,
  SolverAlgorithm,
  VehicleSpec,
  VrpModelType,
  VrpSolution,
} from '../../types/vrp';
import { ALGORITHM_LABELS, formatMinutes } from '../../utils/vrpSolver';
import { VrpNetworkMap } from '../visuals/VrpNetworkMap';
import { LoadUtilizationChart, TimeSpaceLoadChart, TimeWindowGantt } from '../visuals/Charts';
import { Play, BookmarkPlus, ArrowRightLeft, Plus, Trash2, Maximize2, Minimize2, X } from 'lucide-react';

/* ============================================================================
 * Module 04: VRP路径规划引擎 (VrpEngineView)
 * ============================================================================ */
export const VrpEngineView: React.FC<{
  depots: Depot[];
  customers: CustomerNode[];
  vehicles: VehicleSpec[];
  config: LabConfig;
  solution: VrpSolution;
  savedSnapshots: VrpSolution[];
  unitLabel: string;
  onUpdateConfig: (patch: Partial<LabConfig>) => void;
  onSolveNow: () => void;
  onSaveSnapshot: () => void;
}> = ({
  depots,
  customers,
  config,
  solution,
  savedSnapshots,
  unitLabel,
  onUpdateConfig,
  onSolveNow,
  onSaveSnapshot,
}) => {
  const [vehicleSlice, setVehicleSlice] = useState<string | 'ALL'>('ALL');
  const [delayOnly, setDelayOnly] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [showNightBanZone, setShowNightBanZone] = useState(true);
  const [showDemandHeatmap, setShowDemandHeatmap] = useState(true);
  const [showIsochrones, setShowIsochrones] = useState(true);
  const [fullscreenMap, setFullscreenMap] = useState(false);

  useEffect(() => {
    if (!fullscreenMap) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreenMap(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenMap]);

  const nightBanInfo = {
    enabled: config.nightBanEnabled,
    startMin: config.nightBanStartMin,
    endMin: config.nightBanEndMin,
    totalWaitMin: solution.kpis.totalNightBanWaitMin,
    avoidedStops: solution.kpis.nightBanAvoidedStops,
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">总行驶里程</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {solution.kpis.totalDistanceKm.toFixed(1)} <span className="text-xs font-normal text-slate-500">km</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            算法耗时 {solution.solveDurationMs} ms · {ALGORITHM_LABELS[solution.algorithm].split(' ')[0]}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">调度车辆 / 满载率</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {solution.kpis.activeVehicles} 辆 · {solution.kpis.avgLoadRate}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            总配送量 {solution.kpis.totalLoad} {unitLabel}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">时间窗准点率</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {solution.kpis.onTimeRate}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            准时 {solution.kpis.onTimeStops} 站 · 延误 {solution.kpis.delayedStops} 站
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">预计总配送成本</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-blue-700 mt-1">
            ¥{solution.kpis.totalCost.toFixed(0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            含固定 ¥{solution.kpis.fixedCost.toFixed(0)} · 油耗 ¥{solution.kpis.fuelCost.toFixed(0)}
          </div>
        </div>
      </div>

      {/* Main Split: Interactive Route Map + Solver Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 space-y-3">
          {/* Route Slicer Bar */}
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              <button
                onClick={() => setVehicleSlice('ALL')}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  vehicleSlice === 'ALL'
                    ? 'bg-slate-900 text-white font-medium'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                全部车次 ({solution.routes.length})
              </button>
              {solution.routes.map((r) => (
                <button
                  key={r.vehicleId}
                  onClick={() => setVehicleSlice(r.vehicleId)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    vehicleSlice === r.vehicleId
                      ? 'bg-blue-50 text-blue-900 border border-blue-300 font-medium'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: r.color }} />
                  {r.vehicleName}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                <input
                  type="checkbox"
                  checked={delayOnly}
                  onChange={(e) => setDelayOnly(e.target.checked)}
                  className="accent-blue-600"
                />
                仅看延误
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={(e) => setShowLabels(e.target.checked)}
                  className="accent-blue-600"
                />
                节点标签
              </label>
              {config.nightBanEnabled && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                  <input
                    type="checkbox"
                    checked={showNightBanZone}
                    onChange={(e) => setShowNightBanZone(e.target.checked)}
                    className="accent-violet-600"
                  />
                  禁行区覆盖
                </label>
              )}
              <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                <input
                  type="checkbox"
                  checked={showDemandHeatmap}
                  onChange={(e) => setShowDemandHeatmap(e.target.checked)}
                  className="accent-orange-600"
                />
                需求热力
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                <input
                  type="checkbox"
                  checked={showIsochrones}
                  onChange={(e) => setShowIsochrones(e.target.checked)}
                  className="accent-teal-600"
                />
                等时服务圈
              </label>
              <button
                onClick={() => setFullscreenMap(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md text-slate-700 font-medium transition-colors whitespace-nowrap shrink-0"
                title="全屏放大预览路网连线与禁行区覆盖范围"
              >
                <Maximize2 className="w-3.5 h-3.5" /> 全屏放大预览
              </button>
            </div>
          </div>

          <VrpNetworkMap
            depots={depots}
            customers={customers}
            routes={solution.routes}
            selectedVehicleId={vehicleSlice}
            highlightDelayOnly={delayOnly}
            showLabels={showLabels}
            showNightBanZone={showNightBanZone}
            showDemandHeatmap={showDemandHeatmap}
            showIsochrones={showIsochrones}
            speedKmh={config.speedKmh}
            metric={config.metric}
            tortuosity={config.tortuosity}
            nightBanInfo={nightBanInfo}
            unitLabel={unitLabel}
            heightClass="h-[460px]"
          />
        </div>

        {/* Right Solver Control Deck */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-slate-900">路径规划求解参数</h3>

            <div>
              <label className="block text-xs text-slate-500 mb-1.5">VRP 问题模型</label>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
                {(['CVRP', 'VRPTW', 'MDVRP'] as VrpModelType[]).map((m) => (
                  <button
                    key={m}
                    onClick={() => onUpdateConfig({ modelType: m })}
                    className={`py-1.5 text-xs rounded-md font-medium transition-colors ${
                      config.modelType === m ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1.5">优化求解算法</label>
              <div className="space-y-1.5">
                {(Object.keys(ALGORITHM_LABELS) as SolverAlgorithm[]).map((alg) => (
                  <button
                    key={alg}
                    onClick={() => onUpdateConfig({ algorithm: alg })}
                    className={`w-full px-3 py-2 text-xs rounded-lg border text-left transition-colors ${
                      config.algorithm === alg
                        ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-medium'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {ALGORITHM_LABELS[alg]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">发车时刻（支持跨禁行测试）</span>
                <span className="font-mono tabular-nums font-medium">{formatMinutes(config.startTimeMin)}</span>
              </div>
              <input
                type="range"
                min={270}
                max={1290}
                step={15}
                value={config.startTimeMin}
                onChange={(e) => onUpdateConfig({ startTimeMin: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">平均运行车速</span>
                <span className="font-mono tabular-nums font-medium">{config.speedKmh} km/h</span>
              </div>
              <input
                type="range"
                min={25}
                max={75}
                step={1}
                value={config.speedKmh}
                onChange={(e) => onUpdateConfig({ speedKmh: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-medium text-slate-800">
                  夜间禁行规避 ({formatMinutes(config.nightBanStartMin)}–{formatMinutes(config.nightBanEndMin)})
                </div>
                <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                  {config.nightBanEnabled
                    ? solution.kpis.totalNightBanWaitMin > 0
                      ? `触发避让顺延 ${solution.kpis.totalNightBanWaitMin} 分钟`
                      : '全网路径自动避开禁行时段'
                    : '未启用夜间禁行约束'}
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.nightBanEnabled}
                onChange={(e) => onUpdateConfig({ nightBanEnabled: e.target.checked })}
                className="accent-blue-600 shrink-0"
                title="启用或关闭夜间禁行自动规避"
              />
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-100">
            <button
              onClick={onSolveNow}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors"
            >
              <Play className="w-3.5 h-3.5" /> 重新运行路径规划求解
            </button>
            <button
              onClick={onSaveSnapshot}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium rounded-lg transition-colors"
            >
              <BookmarkPlus className="w-3.5 h-3.5" /> 保存当前方案至对比库 ({savedSnapshots.length})
            </button>
          </div>
        </div>
      </div>

      {/* Multi-Scenario Comparison Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-slate-900">多方案求解结果横向对比</h3>
          <span className="text-xs text-slate-500">切换不同算法或车速后点击“保存方案”即可对比帕累托权衡</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">方案记录</th>
                <th className="py-2 px-3 font-medium">模型 / 算法</th>
                <th className="py-2 px-3 font-medium text-right">车辆数</th>
                <th className="py-2 px-3 font-medium text-right">总里程 (km)</th>
                <th className="py-2 px-3 font-medium text-right">平均满载率</th>
                <th className="py-2 px-3 font-medium text-right">准点率</th>
                <th className="py-2 pl-3 font-medium text-right">总成本 (¥)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {[solution, ...savedSnapshots].map((s, idx) => (
                <tr key={s.id} className={idx === 0 ? 'bg-blue-50/50 font-medium' : ''}>
                  <td className="py-2.5 pr-3 text-slate-900">
                    {idx === 0 ? '当前实时方案' : s.label} · {s.timestamp}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {s.modelType} · {ALGORITHM_LABELS[s.algorithm]}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">{s.kpis.activeVehicles}</td>
                  <td className="py-2.5 px-3 text-right font-mono">{s.kpis.totalDistanceKm.toFixed(1)}</td>
                  <td className="py-2.5 px-3 text-right font-mono">{s.kpis.avgLoadRate}%</td>
                  <td className="py-2.5 px-3 text-right font-mono">{s.kpis.onTimeRate}%</td>
                  <td className="py-2.5 pl-3 text-right font-mono text-blue-700">¥{s.kpis.totalCost.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fullscreen Map Preview Modal */}
      {fullscreenMap && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] p-3 sm:p-5 flex flex-col">
          <div className="bg-white border border-slate-200 rounded-xl flex-1 min-h-0 flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  VRP 配送路径全屏放大视图 · {config.modelType} · {ALGORITHM_LABELS[solution.algorithm]}
                </h3>
                <span className="hidden md:inline text-xs font-mono tabular-nums text-slate-500">
                  总里程 {solution.kpis.totalDistanceKm.toFixed(1)} km · 准点率 {solution.kpis.onTimeRate}%
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 overflow-x-auto max-w-[520px]">
                  <button
                    onClick={() => setVehicleSlice('ALL')}
                    className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      vehicleSlice === 'ALL'
                        ? 'bg-slate-900 text-white font-medium'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    全部车次
                  </button>
                  {solution.routes.map((r) => (
                    <button
                      key={r.vehicleId}
                      onClick={() => setVehicleSlice(r.vehicleId)}
                      className={`inline-flex items-center gap-1.5 px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        vehicleSlice === r.vehicleId
                          ? 'bg-blue-50 text-blue-900 border border-blue-300 font-medium'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: r.color }} />
                      {r.vehicleName}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-600 px-2">
                  <label className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={delayOnly}
                      onChange={(e) => setDelayOnly(e.target.checked)}
                      className="accent-blue-600"
                    />
                    仅看延误
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={showLabels}
                      onChange={(e) => setShowLabels(e.target.checked)}
                      className="accent-blue-600"
                    />
                    节点标签
                  </label>
                  {config.nightBanEnabled && (
                    <label className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={showNightBanZone}
                        onChange={(e) => setShowNightBanZone(e.target.checked)}
                        className="accent-violet-600"
                      />
                      禁行区覆盖
                    </label>
                  )}
                  <label className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={showDemandHeatmap}
                      onChange={(e) => setShowDemandHeatmap(e.target.checked)}
                      className="accent-orange-600"
                    />
                    需求热力
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={showIsochrones}
                      onChange={(e) => setShowIsochrones(e.target.checked)}
                      className="accent-teal-600"
                    />
                    等时圈
                  </label>
                </div>

                <button
                  onClick={() => setFullscreenMap(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
                >
                  <Minimize2 className="w-3.5 h-3.5" /> 退出全屏
                </button>
                <button
                  onClick={() => setFullscreenMap(false)}
                  className="p-1 text-slate-500 hover:text-slate-800 rounded"
                  aria-label="关闭全屏预览"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 p-3 bg-slate-50/50">
              <VrpNetworkMap
                depots={depots}
                customers={customers}
                routes={solution.routes}
                selectedVehicleId={vehicleSlice}
                highlightDelayOnly={delayOnly}
                showLabels={showLabels}
                showNightBanZone={showNightBanZone}
                showDemandHeatmap={showDemandHeatmap}
                showIsochrones={showIsochrones}
                speedKmh={config.speedKmh}
                metric={config.metric}
                tortuosity={config.tortuosity}
                nightBanInfo={nightBanInfo}
                unitLabel={unitLabel}
                heightClass="h-full"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * Module 05: 车辆调度与任务分配 (VehicleDispatchView)
 * ============================================================================ */
export const VehicleDispatchView: React.FC<{
  vehicles: VehicleSpec[];
  depots: Depot[];
  config: LabConfig;
  solution: VrpSolution;
  unitLabel: string;
  onUpdateVehicles: (next: VehicleSpec[]) => void;
  onMoveStopBetweenVehicles: (customerId: string, fromVehicleId: string, toVehicleId: string) => void;
}> = ({ vehicles, depots, config, solution, unitLabel, onUpdateVehicles, onMoveStopBetweenVehicles }) => {
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(
    solution.routes[0]?.vehicleId ?? vehicles[0]?.id ?? ''
  );

  const activeRoute = solution.routes.find((r) => r.vehicleId === selectedVehicleId) ?? solution.routes[0];

  const handleAddVehicle = () => {
    const idx = vehicles.length + 1;
    const base = vehicles[0];
    onUpdateVehicles([
      ...vehicles,
      {
        id: `V${idx}-${Date.now().toString().slice(-3)}`,
        name: `增补·运0${idx}`,
        typeName: base?.typeName ?? '4.2m 城市厢货',
        capacity: base?.capacity ?? 200,
        fixedCost: base?.fixedCost ?? 320,
        fuelCostPerKm: base?.fuelCostPerKm ?? 2.1,
        depotId: depots[0]?.id ?? 'D1',
        enabled: true,
      },
    ]);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Load Utilization Chart */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">05. 车辆载重约束与满载率分布</h2>
              <p className="text-xs text-slate-500 mt-0.5">实时监测各车次装载率与超载/低载均衡状态</p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-700">
              车队均载 {solution.kpis.avgLoadRate}%
            </span>
          </div>
          <LoadUtilizationChart routes={solution.routes} unitLabel={unitLabel} />
        </div>

        {/* Fleet Configuration */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900">车队运力参数配置</h3>
            <button
              onClick={handleAddVehicle}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              <Plus className="w-3.5 h-3.5" /> 新增车辆
            </button>
          </div>
          <div className="space-y-2.5 max-h-[290px] overflow-y-auto pr-1">
            {vehicles.map((v) => (
              <div key={v.id} className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={v.enabled}
                    onChange={(e) =>
                      onUpdateVehicles(
                        vehicles.map((item) =>
                          item.id === v.id ? { ...item, enabled: e.target.checked } : item
                        )
                      )
                    }
                    className="accent-blue-600"
                  />
                  <div className="truncate">
                    <div className="font-medium text-slate-900 truncate">{v.name}</div>
                    <div className="text-[11px] text-slate-500">{v.typeName}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <label className="text-slate-500">载重</label>
                  <input
                    type="number"
                    min={10}
                    value={v.capacity}
                    onChange={(e) =>
                      onUpdateVehicles(
                        vehicles.map((item) =>
                          item.id === v.id
                            ? { ...item, capacity: Math.max(10, Number(e.target.value)) }
                            : item
                        )
                      )
                    }
                    className="w-16 px-2 py-1 border border-slate-200 rounded font-mono tabular-nums text-right"
                  />
                  {vehicles.length > 2 && (
                    <button
                      onClick={() => onUpdateVehicles(vehicles.filter((item) => item.id !== v.id))}
                      className="text-slate-400 hover:text-red-600 p-1"
                      title="删除车辆"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Time-Space Trajectory & Stepwise Load Linkage Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">分车次时空轨线与阶梯载重联动图</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              同步刻画车辆行驶里程进展、早到/禁行等待停滞与随停靠逐站递减的剩余载重变化（虚线为卸空返仓空驶段）。
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            均速 {config.speedKmh} km/h · 发车 {formatMinutes(config.startTimeMin)}
          </span>
        </div>
        <TimeSpaceLoadChart
          routes={solution.routes}
          startTimeMin={config.startTimeMin}
          speedKmh={config.speedKmh}
          unitLabel={unitLabel}
          focusVehicleId={activeRoute?.vehicleId}
          onSelectVehicleId={setSelectedVehicleId}
          nightBanEnabled={config.nightBanEnabled}
          nightBanStartMin={config.nightBanStartMin}
          nightBanEndMin={config.nightBanEndMin}
        />
      </div>

      {/* Interactive Order Reassignment Workbench */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">车辆配送任务明细与人工调拨</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              选择车次查看其全部停靠站点，可通过右侧下拉框将订单直接调拨至其他车辆并重算约束。
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {solution.routes.map((r) => (
              <button
                key={r.vehicleId}
                onClick={() => setSelectedVehicleId(r.vehicleId)}
                className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeRoute?.vehicleId === r.vehicleId
                    ? 'bg-white text-slate-900 shadow-xs font-medium'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r.vehicleName} ({r.stops.length}站)
              </button>
            ))}
          </div>
        </div>

        {activeRoute ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">站序</th>
                  <th className="py-2 px-3 font-medium">客户点</th>
                  <th className="py-2 px-3 font-medium text-right">本单需求</th>
                  <th className="py-2 px-3 font-medium text-right">累计装载</th>
                  <th className="py-2 px-3 font-medium text-right">到达时刻</th>
                  <th className="py-2 px-3 font-medium text-right">准时状态</th>
                  <th className="py-2 pl-3 font-medium text-right">跨车调拨</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {activeRoute.stops.map((s, idx) => (
                  <tr key={s.customerId} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-mono text-slate-500">#{idx + 1}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {s.customerId} · {s.customerName}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {s.demand} {unitLabel}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {s.cumulativeLoad} / {activeRoute.capacity}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">{formatMinutes(s.arrivalMin)}</td>
                    <td
                      className={`py-2.5 px-3 text-right font-medium ${
                        s.status === '延误'
                          ? 'text-red-600'
                          : s.status === '禁行规避'
                          ? 'text-violet-700'
                          : s.status === '等待'
                          ? 'text-amber-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      {s.status}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <ArrowRightLeft className="w-3 h-3" />
                        <select
                          value={activeRoute.vehicleId}
                          onChange={(e) => {
                            if (e.target.value !== activeRoute.vehicleId) {
                              onMoveStopBetweenVehicles(
                                s.customerId,
                                activeRoute.vehicleId,
                                e.target.value
                              );
                            }
                          }}
                          className="px-2 py-1 border border-slate-200 rounded bg-white text-slate-700 text-xs"
                        >
                          {solution.routes.map((rOpt) => (
                            <option key={rOpt.vehicleId} value={rOpt.vehicleId}>
                              调至 {rOpt.vehicleName}
                            </option>
                          ))}
                        </select>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-10 text-center text-sm text-slate-400">暂无活跃配送任务</div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * Module 06: 时间窗与动态配送 (TimeWindowView)
 * ============================================================================ */
export const TimeWindowView: React.FC<{
  config: LabConfig;
  solution: VrpSolution;
  unitLabel: string;
  onUpdateConfig: (patch: Partial<LabConfig>) => void;
}> = ({ config, solution, unitLabel, onUpdateConfig }) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | '准时' | '等待' | '延误' | '禁行规避'>('ALL');

  const allStops = solution.routes.flatMap((r) =>
    r.stops.map((s) => ({ ...s, vehicleName: r.vehicleName }))
  );
  const filteredStops =
    statusFilter === 'ALL' ? allStops : allStops.filter((s) => s.status === statusFilter);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">06. 时间窗调度甘特图与夜间禁行规避</h2>
            <p className="text-xs text-slate-500 mt-1">
              配置城市配送夜间禁行时段（默认 22:00–06:00），调节发车时刻与行驶车速观察路径自动避让与准点率波动。
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(['ALL', '准时', '等待', '禁行规避', '延误'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === st ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-600'
                }`}
              >
                {st === 'ALL' ? '全部站点' : st}
              </button>
            ))}
          </div>
        </div>

        {/* Nocturnal Urban Delivery Ban Configuration Bar */}
        <div className="mt-4 p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 font-medium text-slate-900 cursor-pointer">
              <input
                type="checkbox"
                checked={config.nightBanEnabled}
                onChange={(e) => onUpdateConfig({ nightBanEnabled: e.target.checked })}
                className="accent-blue-600"
              />
              <span>启用城市配送夜间禁行时段自动规避</span>
            </label>
            <span className="text-slate-400">·</span>
            <span className="text-slate-600 tabular-nums">
              禁行窗口 {formatMinutes(config.nightBanStartMin)} – {formatMinutes(config.nightBanEndMin)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">禁行开始:</span>
              <select
                value={config.nightBanStartMin}
                disabled={!config.nightBanEnabled}
                onChange={(e) => onUpdateConfig({ nightBanStartMin: Number(e.target.value) })}
                className="px-2 py-1 border border-slate-200 rounded bg-white font-mono text-slate-800 disabled:opacity-50"
              >
                {[1200, 1260, 1290, 1320, 1350, 1380].map((m) => (
                  <option key={m} value={m}>
                    {formatMinutes(m)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">解禁时刻:</span>
              <select
                value={config.nightBanEndMin}
                disabled={!config.nightBanEnabled}
                onChange={(e) => onUpdateConfig({ nightBanEndMin: Number(e.target.value) })}
                className="px-2 py-1 border border-slate-200 rounded bg-white font-mono text-slate-800 disabled:opacity-50"
              >
                {[300, 330, 360, 390, 420, 450].map((m) => (
                  <option key={m} value={m}>
                    {formatMinutes(m)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Interactive Sensitivity Sliders */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 py-4 mb-4 border-b border-slate-100 text-xs">
          <div>
            <div className="flex justify-between mb-1">
              <span className="text-slate-600">集中发车时刻（可调至凌晨/夜间检验避让）</span>
              <span className="font-mono font-semibold text-slate-900">{formatMinutes(config.startTimeMin)}</span>
            </div>
            <input
              type="range"
              min={270}
              max={1290}
              step={15}
              value={config.startTimeMin}
              onChange={(e) => onUpdateConfig({ startTimeMin: Number(e.target.value) })}
              className="w-full accent-blue-600"
            />
          </div>
          <div>
            <div className="flex justify-between mb-1">
              <span className="text-slate-600">车队巡航均速</span>
              <span className="font-mono font-semibold text-slate-900">{config.speedKmh} km/h</span>
            </div>
            <input
              type="range"
              min={25}
              max={75}
              step={1}
              value={config.speedKmh}
              onChange={(e) => onUpdateConfig({ speedKmh: Number(e.target.value) })}
              className="w-full accent-blue-600"
            />
          </div>
          <div className="grid grid-cols-4 gap-2 bg-slate-50 rounded-lg p-2.5 tabular-nums">
            <div className="text-center">
              <div className="text-slate-500">早到等待</div>
              <div className="font-mono font-semibold text-amber-700">{solution.kpis.totalWaitMin}m</div>
            </div>
            <div className="text-center">
              <div className="text-slate-500">禁行避让</div>
              <div className="font-mono font-semibold text-violet-700">{solution.kpis.totalNightBanWaitMin}m</div>
            </div>
            <div className="text-center">
              <div className="text-slate-500">累计延误</div>
              <div className="font-mono font-semibold text-red-600">{solution.kpis.totalDelayMin}m</div>
            </div>
            <div className="text-center">
              <div className="text-slate-500">准点率</div>
              <div className="font-mono font-semibold text-emerald-700">{solution.kpis.onTimeRate}%</div>
            </div>
          </div>
        </div>

        <TimeWindowGantt
          routes={solution.routes}
          startTimeMin={config.startTimeMin}
          statusFilter={statusFilter}
          nightBanEnabled={config.nightBanEnabled}
          nightBanStartMin={config.nightBanStartMin}
          nightBanEndMin={config.nightBanEndMin}
        />
      </div>

      {/* Synchronized Time-Space Trajectory & Load Linkage Analysis */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">分车次时空轨线与载重联动分析</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              联合观察客户时间窗 [e_i, l_i]、夜间禁行等待拐点、早到停滞与车辆随站卸载的阶梯载重走势。
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            总等待 {solution.kpis.totalWaitMin}m · 禁行避让 {solution.kpis.totalNightBanWaitMin}m · 准点率 {solution.kpis.onTimeRate}%
          </span>
        </div>
        <TimeSpaceLoadChart
          routes={solution.routes}
          startTimeMin={config.startTimeMin}
          speedKmh={config.speedKmh}
          unitLabel={unitLabel}
          nightBanEnabled={config.nightBanEnabled}
          nightBanStartMin={config.nightBanStartMin}
          nightBanEndMin={config.nightBanEndMin}
        />
      </div>

      {/* Detailed Arrival & Delay Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">
          站点服务时刻、禁行规避与时间窗偏离明细 ({filteredStops.length} 条)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">车次</th>
                <th className="py-2 px-3 font-medium">客户点</th>
                <th className="py-2 px-3 font-medium text-right">要求时间窗</th>
                <th className="py-2 px-3 font-medium text-right">到达时刻</th>
                <th className="py-2 px-3 font-medium text-right">离开时刻</th>
                <th className="py-2 px-3 font-medium text-right">等待 (min)</th>
                <th className="py-2 px-3 font-medium text-right">禁行避让 (min)</th>
                <th className="py-2 px-3 font-medium text-right">延误 (min)</th>
                <th className="py-2 pl-3 font-medium text-right">状态</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {filteredStops.map((s) => (
                <tr key={s.customerId} className="hover:bg-slate-50">
                  <td className="py-2 pr-3 text-slate-700 font-medium">{s.vehicleName}</td>
                  <td className="py-2 px-3 text-slate-900">
                    {s.customerId} · {s.customerName}
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-slate-600">
                    {formatMinutes(s.twStart)} – {formatMinutes(s.twEnd)}
                  </td>
                  <td className="py-2 px-3 text-right font-mono">{formatMinutes(s.arrivalMin)}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatMinutes(s.departureMin)}</td>
                  <td className="py-2 px-3 text-right font-mono text-amber-700">
                    {s.waitMin > 0 ? `+${s.waitMin}` : '0'}
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-violet-700">
                    {s.nightBanWaitMin > 0 ? `+${s.nightBanWaitMin}` : '0'}
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-red-600">
                    {s.delayMin > 0 ? `+${s.delayMin}` : '0'}
                  </td>
                  <td
                    className={`py-2 pl-3 text-right font-medium ${
                      s.status === '延误'
                        ? 'text-red-600'
                        : s.status === '禁行规避'
                        ? 'text-violet-700'
                        : s.status === '等待'
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {s.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
