import React, { useMemo, useState } from 'react';
import {
  CaseCategory,
  CaseScenario,
  CustomerNode,
  Depot,
  DistanceMetric,
  LabConfig,
  NodePriority,
  VrpModelType,
  VrpSolution,
} from '../../types/vrp';
import { CASE_LIBRARY } from '../../data/caseLibrary';
import { calcDistance, formatMinutes } from '../../utils/vrpSolver';
import { DistanceHeatmap } from '../visuals/Charts';
import { VrpNetworkMap } from '../visuals/VrpNetworkMap';
import { Plus, Trash2, Shuffle, Check, ArrowRight, MapPin } from 'lucide-react';

/* ============================================================================
 * Module 01: 物流配送代数模型 (AlgebraicModelView)
 * ============================================================================ */
export const AlgebraicModelView: React.FC<{
  depots: Depot[];
  customers: CustomerNode[];
  config: LabConfig;
  solution: VrpSolution;
  unitLabel: string;
  onUpdateConfig: (patch: Partial<LabConfig>) => void;
}> = ({ depots, customers, config, solution, unitLabel, onUpdateConfig }) => {
  const [selectedConstraint, setSelectedConstraint] = useState<'all' | 'cap' | 'flow' | 'tw' | 'night'>('all');

  const totalDemand = useMemo(() => customers.reduce((s, c) => s + c.demand, 0), [customers]);

  return (
    <div className="space-y-6">
      {/* Model Selector & Live Algebraic Objective */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">01. 物流配送代数模型与距离矩阵</h2>
            <p className="text-xs text-slate-500 mt-1">
              选择运筹学标准模型并调整路网度量参数，实时联动目标函数与距离矩阵热力图。
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['CVRP', 'VRPTW', 'MDVRP'] as VrpModelType[]).map((m) => (
              <button
                key={m}
                onClick={() => onUpdateConfig({ modelType: m })}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  config.modelType === m
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m === 'CVRP' ? 'CVRP 容量约束' : m === 'VRPTW' ? 'VRPTW 时间窗' : 'MDVRP 多仓协同'}
              </button>
            ))}
          </div>
        </div>

        {/* Live Equation + Plugged Values */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5">
          <div className="lg:col-span-7 space-y-4">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80">
              <div className="text-xs font-medium text-slate-500 mb-2">目标函数（最小化总物流配送成本）</div>
              <div className="font-mono text-sm text-slate-900 leading-relaxed overflow-x-auto">
                min Z = Σ<sub>k∈K</sub> F<sub>k</sub>·y<sub>k</sub> + Σ<sub>k∈K</sub> Σ<sub>i∈V</sub> Σ<sub>j∈V</sub> c<sub>ij</sub><sup>k</sup>·x<sub>ijk</sub>
                {config.modelType !== 'CVRP' && (
                  <span> + α·Σ<sub>i∈N</sub> max(0, a<sub>i</sub> - l<sub>i</sub>)</span>
                )}
              </div>
              <div className="mt-3 pt-3 border-t border-slate-200/70 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                <div>
                  <div className="text-slate-500">启用车数 Σy_k</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {solution.kpis.activeVehicles} 辆
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">固定成本 F·K</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    ¥{solution.kpis.fixedCost.toFixed(1)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">运输油耗 Σc·x</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    ¥{solution.kpis.fuelCost.toFixed(1)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">违约惩罚 α·Δt</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    ¥{solution.kpis.penaltyCost.toFixed(1)}
                  </div>
                </div>
              </div>
            </div>

            {/* Constraint Slicer */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="text-xs font-medium text-slate-700">模型约束条件切片</span>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { k: 'all', label: '全部约束' },
                      { k: 'flow', label: '流守恒' },
                      { k: 'cap', label: '载重容量' },
                      { k: 'tw', label: '时间窗' },
                      { k: 'night', label: '夜间禁行' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.k}
                      onClick={() => setSelectedConstraint(item.k)}
                      className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        selectedConstraint === item.k
                          ? 'bg-white text-slate-900 shadow-xs font-medium'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 text-xs">
                {(selectedConstraint === 'all' || selectedConstraint === 'flow') && (
                  <div className="p-3 rounded-lg border border-slate-200 flex items-start justify-between gap-4">
                    <div>
                      <div className="font-medium text-slate-900">1. 访问唯一性与流平衡约束</div>
                      <div className="font-mono text-[11px] text-slate-600 mt-1">
                        Σ<sub>k</sub> Σ<sub>i</sub> x<sub>ijk</sub> = 1 (∀j∈N), &nbsp; Σ<sub>i</sub> x<sub>ijk</sub> - Σ<sub>i</sub> x<sub>jik</sub> = 0
                      </div>
                    </div>
                    <span className="text-emerald-700 font-medium whitespace-nowrap shrink-0">
                      覆盖 {solution.kpis.totalStops}/{customers.length} 客户
                    </span>
                  </div>
                )}

                {(selectedConstraint === 'all' || selectedConstraint === 'cap') && (
                  <div className="p-3 rounded-lg border border-slate-200 flex items-start justify-between gap-4">
                    <div>
                      <div className="font-medium text-slate-900">2. 车辆载重容量上界约束</div>
                      <div className="font-mono text-[11px] text-slate-600 mt-1">
                        Σ<sub>i∈N</sub> q<sub>i</sub>·(Σ<sub>j</sub> x<sub>ijk</sub>) ≤ Q<sub>k</sub> (∀k∈K)
                      </div>
                    </div>
                    <span className="text-slate-700 font-mono tabular-nums whitespace-nowrap shrink-0">
                      总需求 {totalDemand} {unitLabel}
                    </span>
                  </div>
                )}

                {(selectedConstraint === 'all' || selectedConstraint === 'tw') && (
                  <div className="p-3 rounded-lg border border-slate-200 flex items-start justify-between gap-4">
                    <div>
                      <div className="font-medium text-slate-900">3. 客户服务时间窗与时序递推约束</div>
                      <div className="font-mono text-[11px] text-slate-600 mt-1">
                        a<sub>j</sub> ≥ a<sub>i</sub> + s<sub>i</sub> + t<sub>ij</sub> - M(1 - x<sub>ijk</sub>), &nbsp; e<sub>i</sub> ≤ a<sub>i</sub> ≤ l<sub>i</sub>
                      </div>
                    </div>
                    <span
                      className={`font-mono tabular-nums whitespace-nowrap shrink-0 ${
                        config.modelType === 'CVRP'
                          ? 'text-slate-400'
                          : solution.kpis.delayedStops > 0
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {config.modelType === 'CVRP'
                        ? 'CVRP模式下松弛'
                        : `准时率 ${solution.kpis.onTimeRate}%`}
                    </span>
                  </div>
                )}

                {(selectedConstraint === 'all' || selectedConstraint === 'night') && (
                  <div className="p-3 rounded-lg border border-slate-200 flex items-start justify-between gap-4">
                    <div>
                      <div className="font-medium text-slate-900">4. 城市配送夜间禁行时段规避约束</div>
                      <div className="font-mono text-[11px] text-slate-600 mt-1">
                        [a<sub>i</sub>, d<sub>i</sub>] ∩ [T<sub>ban</sub><sup>start</sup>, T<sub>ban</sub><sup>end</sup>] = ∅, &nbsp; 若驶入禁行区则顺延至解禁时刻 T<sub>ban</sub><sup>end</sup>
                      </div>
                    </div>
                    <span
                      className={`font-mono tabular-nums whitespace-nowrap shrink-0 ${
                        !config.nightBanEnabled
                          ? 'text-slate-400'
                          : solution.kpis.totalNightBanWaitMin > 0
                          ? 'text-violet-700 font-medium'
                          : 'text-emerald-700'
                      }`}
                    >
                      {!config.nightBanEnabled
                        ? '已关闭'
                        : solution.kpis.totalNightBanWaitMin > 0
                        ? `自动避让 ${solution.kpis.totalNightBanWaitMin}m`
                        : `${formatMinutes(config.nightBanStartMin)}–${formatMinutes(config.nightBanEndMin)} 零触及`}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Parameter Tuning */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-4 rounded-lg border border-slate-200 space-y-4">
              <div className="text-sm font-semibold text-slate-900">路网距离度量与成本系数设置</div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-600">距离度量公式 d(i, j)</span>
                  <span className="font-mono text-slate-900">
                    {config.metric === 'euclidean' ? '欧氏距离 L2' : '曼哈顿街区距离 L1'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'euclidean', label: '欧氏直线 × 绕行系数' },
                      { id: 'manhattan', label: '曼哈顿网格 L1' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      onClick={() => onUpdateConfig({ metric: item.id as DistanceMetric })}
                      className={`px-3 py-2 text-xs rounded-lg border text-left transition-colors ${
                        config.metric === item.id
                          ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-medium'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-slate-600">道路非直线绕行系数 (τ)</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {config.tortuosity.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={1.0}
                  max={1.5}
                  step={0.02}
                  value={config.tortuosity}
                  onChange={(e) => onUpdateConfig({ tortuosity: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-slate-600">平均配送行驶车速 (v)</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {config.speedKmh} km/h
                  </span>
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

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-slate-600">时间窗延误惩罚系数 (α)</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    ¥{config.timePenaltyPerMin} / 分钟
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={35}
                  step={1}
                  value={config.timePenaltyPerMin}
                  onChange={(e) => onUpdateConfig({ timePenaltyPerMin: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">城市配送夜间禁行时段约束</span>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
                    <input
                      type="checkbox"
                      checked={config.nightBanEnabled}
                      onChange={(e) => onUpdateConfig({ nightBanEnabled: e.target.checked })}
                      className="accent-blue-600"
                    />
                    <span>{config.nightBanEnabled ? '已启用自动规避' : '未启用'}</span>
                  </label>
                </div>
                {config.nightBanEnabled && (
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">禁行开始</label>
                      <select
                        value={config.nightBanStartMin}
                        onChange={(e) => onUpdateConfig({ nightBanStartMin: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono text-slate-800"
                      >
                        {[1200, 1260, 1290, 1320, 1350, 1380].map((m) => (
                          <option key={m} value={m}>
                            {formatMinutes(m)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">解禁通行</label>
                      <select
                        value={config.nightBanEndMin}
                        onChange={(e) => onUpdateConfig({ nightBanEndMin: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono text-slate-800"
                      >
                        {[300, 330, 360, 390, 420, 450].map((m) => (
                          <option key={m} value={m}>
                            {formatMinutes(m)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Distance Matrix Heatmap */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-4">节点间距离矩阵热力图</h3>
        <DistanceHeatmap
          depots={depots}
          customers={customers}
          metric={config.metric}
          tortuosity={config.tortuosity}
        />
      </div>
    </div>
  );
};

/* ============================================================================
 * Module 02: 六大实战案例库 (CaseLibraryView)
 * ============================================================================ */
export const CaseLibraryView: React.FC<{
  activeCaseId: string;
  onSelectCase: (scenario: CaseScenario) => void;
}> = ({ activeCaseId, onSelectCase }) => {
  const [catFilter, setCatFilter] = useState<'ALL' | CaseCategory>('ALL');
  const [modelFilter, setModelFilter] = useState<'ALL' | VrpModelType>('ALL');

  const filtered = CASE_LIBRARY.filter((c) => {
    if (catFilter !== 'ALL' && c.category !== catFilter) return false;
    if (modelFilter !== 'ALL' && c.modelType !== modelFilter) return false;
    return true;
  });

  const categories: Array<'ALL' | CaseCategory> = [
    'ALL',
    '城市配送',
    '冷链物流',
    '电商配送',
    '快递运输',
    '医药配送',
    '多仓配送',
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">02. 六大供应链物流实战案例库</h2>
            <p className="text-xs text-slate-500 mt-1">
              覆盖城市商超、冷链生鲜、电商大促、快递接驳、GSP医药及多仓协同六大典型业务场景。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCatFilter(cat)}
                  className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    catFilter === cat
                      ? 'bg-white text-slate-900 shadow-xs font-medium'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat === 'ALL' ? '全部行业' : cat}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'CVRP', 'VRPTW', 'MDVRP'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setModelFilter(m)}
                  className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    modelFilter === m
                      ? 'bg-white text-slate-900 shadow-xs font-medium'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m === 'ALL' ? '全模型' : m}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Case Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filtered.map((item) => {
          const isActive = item.id === activeCaseId;
          const totalDemand = item.customers.reduce((s, c) => s + c.demand, 0);
          return (
            <div
              key={item.id}
              className={`bg-white rounded-xl p-5 flex flex-col justify-between transition-colors ${
                isActive ? 'border-2 border-blue-600' : 'border border-slate-200 hover:border-slate-300'
              }`}
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                  <span>
                    {item.category} · {item.modelType} · {item.depots.length}仓 / {item.customers.length}点
                  </span>
                  {isActive && (
                    <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                      <Check className="w-3.5 h-3.5" /> 当前载入
                    </span>
                  )}
                </div>

                <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{item.summary}</p>

                {/* Mini SVG Spatial Topology Preview */}
                <div className="my-4 h-28 w-full bg-slate-50 border border-slate-200/80 rounded-lg p-2">
                  <svg viewBox="0 0 100 100" className="w-full h-full" preserveAspectRatio="xMidYMid meet">
                    {item.customers.map((c) => {
                      const nearest = item.depots[0];
                      return (
                        <g key={c.id}>
                          <line
                            x1={nearest.x}
                            y1={100 - nearest.y}
                            x2={c.x}
                            y2={100 - c.y}
                            stroke="#CBD5E1"
                            strokeWidth={0.5}
                            strokeDasharray="1.5 1.5"
                          />
                          <circle
                            cx={c.x}
                            cy={100 - c.y}
                            r={2.2}
                            fill={c.priority === '加急' ? '#D97706' : '#2563EB'}
                          />
                        </g>
                      );
                    })}
                    {item.depots.map((d) => (
                      <rect
                        key={d.id}
                        x={d.x - 3}
                        y={100 - d.y - 3}
                        width={6}
                        height={6}
                        rx={1}
                        fill="#0F172A"
                      />
                    ))}
                  </svg>
                </div>

                <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-slate-100 text-xs tabular-nums">
                  <div>
                    <div className="text-slate-400">总需求量</div>
                    <div className="font-mono font-semibold text-slate-900">
                      {totalDemand} {item.unitLabel}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">配置运力</div>
                    <div className="font-mono font-semibold text-slate-900">{item.vehicles.length} 辆车</div>
                  </div>
                  <div>
                    <div className="text-slate-400">建议时速</div>
                    <div className="font-mono font-semibold text-slate-900">
                      {item.recommendedConfig.speedKmh ?? 40} km/h
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-4 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 truncate">{item.highlights.join(' · ')}</span>
                <button
                  onClick={() => onSelectCase(item)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {isActive ? '重置并重新求解' : '载入实验室'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ============================================================================
 * Module 03: 配送网络与客户管理 (NetworkManagerView)
 * ============================================================================ */
export const NetworkManagerView: React.FC<{
  depots: Depot[];
  customers: CustomerNode[];
  config: LabConfig;
  unitLabel: string;
  onUpdateCustomers: (next: CustomerNode[]) => void;
  onUpdateDepots: (next: Depot[]) => void;
}> = ({ depots, customers, config, unitLabel, onUpdateCustomers, onUpdateDepots }) => {
  const [selectedId, setSelectedId] = useState<string | null>(customers[0]?.id ?? null);
  const [clickAddMode, setClickAddMode] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | NodePriority>('ALL');
  const [zoneFilter, setZoneFilter] = useState<string>('ALL');
  const [showDemandHeatmap, setShowDemandHeatmap] = useState(true);
  const [showIsochrones, setShowIsochrones] = useState(true);

  const zones = useMemo(() => ['ALL', ...Array.from(new Set(customers.map((c) => c.zone)))], [customers]);
  const selectedCust = customers.find((c) => c.id === selectedId) ?? customers[0] ?? null;

  const filteredCustomers = customers.filter((c) => {
    if (priorityFilter !== 'ALL' && c.priority !== priorityFilter) return false;
    if (zoneFilter !== 'ALL' && c.zone !== zoneFilter) return false;
    return true;
  });

  const maxReach30Km = config.speedKmh * 0.5;
  const covered30Count = useMemo(() => {
    if (depots.length === 0) return 0;
    return filteredCustomers.filter((c) =>
      depots.some((d) => calcDistance(d, c, config.metric, config.tortuosity) <= maxReach30Km)
    ).length;
  }, [depots, filteredCustomers, config.metric, config.tortuosity, maxReach30Km]);

  const handleMoveCustomer = (id: string, x: number, y: number) => {
    onUpdateCustomers(customers.map((c) => (c.id === id ? { ...c, x, y } : c)));
  };

  const handleMoveDepot = (id: string, x: number, y: number) => {
    onUpdateDepots(depots.map((d) => (d.id === id ? { ...d, x, y } : d)));
  };

  const handleAddAtPoint = (x: number, y: number) => {
    const num = customers.length + 1;
    const newId = `C${String(num).padStart(2, '0')}`;
    const newNode: CustomerNode = {
      id: newId,
      name: `新增客户点 ${num}`,
      x,
      y,
      demand: Math.round(customers.reduce((s, c) => s + c.demand, 0) / Math.max(1, customers.length)),
      serviceTime: 15,
      twStart: 510,
      twEnd: 690,
      priority: '标准',
      zone: '扩展区',
    };
    onUpdateCustomers([...customers, newNode]);
    setSelectedId(newId);
    setClickAddMode(false);
  };

  const handleRandomizePositions = () => {
    onUpdateCustomers(
      customers.map((c) => ({
        ...c,
        x: Number((10 + Math.random() * 80).toFixed(1)),
        y: Number((10 + Math.random() * 80).toFixed(1)),
      }))
    );
  };

  const handleDeleteSelected = (id: string) => {
    if (customers.length <= 3) return;
    const next = customers.filter((c) => c.id !== id);
    onUpdateCustomers(next);
    setSelectedId(next[0]?.id ?? null);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">03. 配送网络拓扑与客户节点管理</h2>
            <p className="text-xs text-slate-500 mt-1">
              在画布中直接拖拽配送中心或客户点调整坐标，或开启点选新增节点并编辑订单需求与时间窗。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setClickAddMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                clickAddMode
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              {clickAddMode ? '请在地图点击落点' : '在地图新增客户点'}
            </button>
            <button
              onClick={handleRandomizePositions}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Shuffle className="w-3.5 h-3.5" /> 随机重排分布
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Interactive Map + Node Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 space-y-3">
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-4 text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showDemandHeatmap}
                  onChange={(e) => setShowDemandHeatmap(e.target.checked)}
                  className="accent-orange-600"
                />
                需求热力气泡
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showIsochrones}
                  onChange={(e) => setShowIsochrones(e.target.checked)}
                  className="accent-teal-600"
                />
                服务等时圈 (15/30/60m)
              </label>
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500">
              {config.speedKmh} km/h · 30分钟等时圈覆盖 {covered30Count}/{filteredCustomers.length} 客户点
            </div>
          </div>

          <VrpNetworkMap
            depots={depots}
            customers={filteredCustomers}
            selectedCustomerId={selectedId}
            showDemandHeatmap={showDemandHeatmap}
            showIsochrones={showIsochrones}
            speedKmh={config.speedKmh}
            metric={config.metric}
            tortuosity={config.tortuosity}
            interactiveDrag={!clickAddMode}
            clickToAddMode={clickAddMode}
            unitLabel={unitLabel}
            onSelectCustomer={setSelectedId}
            onMoveCustomer={handleMoveCustomer}
            onMoveDepot={handleMoveDepot}
            onCanvasClickAdd={handleAddAtPoint}
            heightClass="h-[440px]"
          />
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          {selectedCust ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    节点属性编辑 · {selectedCust.id}
                  </h3>
                </div>
                <button
                  onClick={() => handleDeleteSelected(selectedCust.id)}
                  disabled={customers.length <= 3}
                  className="inline-flex items-center gap-1 text-xs text-red-600 hover:text-red-700 disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" /> 移除节点
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="col-span-2">
                  <label className="block text-slate-500 mb-1">客户名称</label>
                  <input
                    type="text"
                    value={selectedCust.name}
                    onChange={(e) =>
                      onUpdateCustomers(
                        customers.map((c) => (c.id === selectedCust.id ? { ...c, name: e.target.value } : c))
                      )
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">X 坐标 (km)</label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={selectedCust.x}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      const clamped = Math.max(2, Math.min(98, Number.isFinite(val) ? val : selectedCust.x));
                      handleMoveCustomer(selectedCust.id, clamped, selectedCust.y);
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Y 坐标 (km)</label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={selectedCust.y}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      const clamped = Math.max(2, Math.min(98, Number.isFinite(val) ? val : selectedCust.y));
                      handleMoveCustomer(selectedCust.id, selectedCust.x, clamped);
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">订单需求 ({unitLabel})</label>
                  <input
                    type="number"
                    min={1}
                    value={selectedCust.demand}
                    onChange={(e) =>
                      onUpdateCustomers(
                        customers.map((c) =>
                          c.id === selectedCust.id ? { ...c, demand: Math.max(1, Number(e.target.value)) } : c
                        )
                      )
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">卸货服务时长 (分钟)</label>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={selectedCust.serviceTime}
                    onChange={(e) =>
                      onUpdateCustomers(
                        customers.map((c) =>
                          c.id === selectedCust.id
                            ? { ...c, serviceTime: Math.max(5, Number(e.target.value)) }
                            : c
                        )
                      )
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">
                    最早收货 ({formatMinutes(selectedCust.twStart)})
                  </label>
                  <input
                    type="range"
                    min={450}
                    max={750}
                    step={5}
                    value={selectedCust.twStart}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onUpdateCustomers(
                        customers.map((c) =>
                          c.id === selectedCust.id
                            ? { ...c, twStart: val, twEnd: Math.max(val + 30, c.twEnd) }
                            : c
                        )
                      );
                    }}
                    className="w-full accent-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">
                    最晚截止 ({formatMinutes(selectedCust.twEnd)})
                  </label>
                  <input
                    type="range"
                    min={480}
                    max={840}
                    step={5}
                    value={selectedCust.twEnd}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onUpdateCustomers(
                        customers.map((c) =>
                          c.id === selectedCust.id
                            ? { ...c, twEnd: Math.max(c.twStart + 20, val) }
                            : c
                        )
                      );
                    }}
                    className="w-full accent-blue-600"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-slate-500 mb-1">配送优先级</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['标准', '优先', '加急'] as NodePriority[]).map((p) => (
                      <button
                        key={p}
                        onClick={() =>
                          onUpdateCustomers(
                            customers.map((c) => (c.id === selectedCust.id ? { ...c, priority: p } : c))
                          )
                        }
                        className={`py-1.5 rounded-lg border text-xs font-medium ${
                          selectedCust.priority === p
                            ? 'border-blue-600 bg-blue-50 text-blue-900'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-16 text-center text-sm text-slate-400">请在左侧地图或下方表格中选择节点</div>
          )}

          {/* Depot Quick Summary */}
          <div className="pt-4 mt-4 border-t border-slate-100 text-xs text-slate-500">
            配送中心: {depots.map((d) => `${d.name}(${d.x}, ${d.y})`).join(' · ')}
          </div>
        </div>
      </div>

      {/* Node Table with Slicers */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-sm font-semibold text-slate-900">
            客户订单明细表 ({filteredCustomers.length} / {customers.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', '加急', '优先', '标准'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setPriorityFilter(p)}
                  className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    priorityFilter === p ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-600'
                  }`}
                >
                  {p === 'ALL' ? '全优先级' : p}
                </button>
              ))}
            </div>
            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z === 'ALL' ? '全部配送片区' : z}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-3 font-medium">编号</th>
                <th className="py-2.5 px-3 font-medium">客户名称</th>
                <th className="py-2.5 px-3 font-medium">片区</th>
                <th className="py-2.5 px-3 font-medium text-right">坐标 (km)</th>
                <th className="py-2.5 px-3 font-medium text-right">需求 ({unitLabel})</th>
                <th className="py-2.5 px-3 font-medium text-right">时间窗</th>
                <th className="py-2.5 pl-3 font-medium text-right">优先级</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {filteredCustomers.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`cursor-pointer transition-colors ${
                    selectedId === c.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="py-2.5 pr-3 font-mono font-medium text-slate-900">{c.id}</td>
                  <td className="py-2.5 px-3 text-slate-800">{c.name}</td>
                  <td className="py-2.5 px-3 text-slate-500">{c.zone}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                    ({c.x}, {c.y})
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900">
                    {c.demand}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                    {formatMinutes(c.twStart)} – {formatMinutes(c.twEnd)}
                  </td>
                  <td
                    className={`py-2.5 pl-3 text-right font-medium ${
                      c.priority === '加急'
                        ? 'text-amber-700'
                        : c.priority === '优先'
                        ? 'text-blue-700'
                        : 'text-slate-600'
                    }`}
                  >
                    {c.priority}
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
