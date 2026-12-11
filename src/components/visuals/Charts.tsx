import React, { useState } from 'react';
import {
  ConvergencePoint,
  CustomerNode,
  Depot,
  DistanceMetric,
  VehicleRoute,
} from '../../types/vrp';
import { calcDistance, formatMinutes } from '../../utils/vrpSolver';

/* 1. Distance Matrix Heatmap */
export const DistanceHeatmap: React.FC<{
  depots: Depot[];
  customers: CustomerNode[];
  metric: DistanceMetric;
  tortuosity: number;
}> = ({ depots, customers, metric, tortuosity }) => {
  const [hoveredCell, setHoveredCell] = useState<{ r: number; c: number; dist: number } | null>(null);
  const nodes = [
    ...depots.map((d) => ({ id: d.id, label: d.id, name: d.name, x: d.x, y: d.y })),
    ...customers.slice(0, 14).map((c) => ({ id: c.id, label: c.id, name: c.name, x: c.x, y: c.y })),
  ];

  let maxD = 1;
  const matrix: number[][] = nodes.map((a) =>
    nodes.map((b) => {
      const d = calcDistance(a, b, metric, tortuosity);
      if (d > maxD) maxD = d;
      return d;
    })
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span>
          展示前 {nodes.length} 个核心节点对称距离矩阵 (km) · 绕行系数 {tortuosity.toFixed(2)}
        </span>
        {hoveredCell ? (
          <span className="font-mono tabular-nums text-slate-900 font-medium">
            {nodes[hoveredCell.r].label} → {nodes[hoveredCell.c].label}: {hoveredCell.dist.toFixed(2)} km
          </span>
        ) : (
          <span className="text-slate-400">悬停单元格查看节点间距离</span>
        )}
      </div>
      <div className="overflow-x-auto">
        <div
          className="grid gap-[2px] min-w-[460px]"
          style={{ gridTemplateColumns: `56px repeat(${nodes.length}, minmax(22px, 1fr))` }}
        >
          <div />
          {nodes.map((n) => (
            <div key={n.id} className="text-[10px] font-mono text-slate-500 text-center pb-1 truncate">
              {n.label}
            </div>
          ))}
          {nodes.map((rowNode, rIdx) => (
            <React.Fragment key={rowNode.id}>
              <div className="text-[10px] font-mono text-slate-600 pr-2 flex items-center justify-end truncate">
                {rowNode.label}
              </div>
              {nodes.map((colNode, cIdx) => {
                const dist = matrix[rIdx][cIdx];
                const intensity = dist / maxD;
                const isDiag = rIdx === cIdx;
                const bg = isDiag
                  ? '#F1F5F9'
                  : `rgba(37, 99, 235, ${(0.08 + intensity * 0.78).toFixed(2)})`;
                return (
                  <div
                    key={colNode.id}
                    onMouseEnter={() => setHoveredCell({ r: rIdx, c: cIdx, dist })}
                    onMouseLeave={() => setHoveredCell(null)}
                    className="h-6 rounded-[3px] flex items-center justify-center text-[9px] font-mono tabular-nums transition-transform hover:scale-105 cursor-default"
                    style={{
                      backgroundColor: bg,
                      color: intensity > 0.52 ? '#FFFFFF' : '#1E293B',
                    }}
                    title={`${rowNode.name} → ${colNode.name}: ${dist.toFixed(2)} km`}
                  >
                    {isDiag ? '0' : Math.round(dist)}
                  </div>
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
};

/* 2. Vehicle Load Capacity Utilization Bars */
export const LoadUtilizationChart: React.FC<{
  routes: VehicleRoute[];
  unitLabel: string;
}> = ({ routes, unitLabel }) => {
  if (routes.length === 0) {
    return <div className="py-10 text-center text-sm text-slate-400">暂无车辆调度数据</div>;
  }
  return (
    <div className="space-y-3">
      {routes.map((r) => {
        const pct = Math.min(115, r.loadRate);
        const isOver = r.loadRate > 100;
        const isLow = r.loadRate < 45 && r.stops.length > 0;
        const barColor = isOver ? '#DC2626' : isLow ? '#D97706' : r.color;
        return (
          <div key={r.vehicleId} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-900">{r.vehicleName}</span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-500">{r.typeName}</span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-500">{r.stops.length} 站</span>
              </div>
              <div className="font-mono tabular-nums text-slate-700">
                {r.totalLoad} / {r.capacity} {unitLabel} ({r.loadRate.toFixed(1)}%)
                {isOver && <span className="ml-2 text-red-600 font-semibold">超载</span>}
                {isLow && <span className="ml-2 text-amber-600">低载</span>}
              </div>
            </div>
            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${Math.min(100, pct)}%`, backgroundColor: barColor }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* 3. Time Window Gantt Chart */
export const TimeWindowGantt: React.FC<{
  routes: VehicleRoute[];
  startTimeMin: number;
  statusFilter: 'ALL' | '准时' | '等待' | '延误' | '禁行规避';
  nightBanEnabled?: boolean;
  nightBanStartMin?: number;
  nightBanEndMin?: number;
}> = ({
  routes,
  startTimeMin,
  statusFilter,
  nightBanEnabled = false,
  nightBanStartMin = 1320,
  nightBanEndMin = 360,
}) => {
  const activeRoutes = routes.filter((r) => r.stops.length > 0);
  if (activeRoutes.length === 0) {
    return <div className="py-12 text-center text-sm text-slate-400">请先运行路径规划求解以生成甘特时序图</div>;
  }

  const maxStopTime = Math.max(
    900,
    ...activeRoutes.flatMap((r) => r.stops.map((s) => s.departureMin + 30))
  );
  const minAxis = Math.min(startTimeMin - 30, nightBanEnabled ? nightBanEndMin - 60 : 450, 450);
  const maxAxis = Math.max(900, Math.ceil(maxStopTime / 60) * 60);
  const span = Math.max(60, maxAxis - minAxis);
  const toPct = (t: number) => Math.max(0, Math.min(100, ((t - minAxis) / span) * 100));

  const ticks: number[] = [];
  const tickStep = span > 720 ? 120 : 60;
  for (let t = Math.ceil(minAxis / tickStep) * tickStep; t <= maxAxis; t += tickStep) {
    ticks.push(t);
  }

  // Compute nocturnal ban intervals overlapping [minAxis, maxAxis]
  const banBands: Array<{ start: number; end: number }> = [];
  if (nightBanEnabled && nightBanStartMin !== nightBanEndMin) {
    for (let dayOffset = -1440; dayOffset <= 1440; dayOffset += 1440) {
      if (nightBanStartMin > nightBanEndMin) {
        // e.g. [dayOffset + 1320, dayOffset + 1440 + 360]
        const s = dayOffset + nightBanStartMin;
        const e = dayOffset + 1440 + nightBanEndMin;
        if (e > minAxis && s < maxAxis) {
          banBands.push({ start: Math.max(minAxis, s), end: Math.min(maxAxis, e) });
        }
      } else {
        const s = dayOffset + nightBanStartMin;
        const e = dayOffset + nightBanEndMin;
        if (e > minAxis && s < maxAxis) {
          banBands.push({ start: Math.max(minAxis, s), end: Math.min(maxAxis, e) });
        }
      }
    }
  }

  return (
    <div className="space-y-3 overflow-x-auto">
      <div className="min-w-[680px]">
        {/* Time Axis Header */}
        <div className="flex items-center border-b border-slate-200 pb-2 mb-2">
          <div className="w-36 shrink-0 text-xs font-medium text-slate-500">车次 / 节点进度</div>
          <div className="flex-1 relative h-5">
            {ticks.map((t) => (
              <div
                key={t}
                className="absolute top-0 text-[11px] font-mono tabular-nums text-slate-400 -translate-x-1/2"
                style={{ left: `${toPct(t)}%` }}
              >
                {formatMinutes(t)}
              </div>
            ))}
          </div>
        </div>

        {/* Rows */}
        <div className="space-y-2.5">
          {activeRoutes.map((r) => {
            const filteredStops =
              statusFilter === 'ALL' ? r.stops : r.stops.filter((s) => s.status === statusFilter);

            return (
              <div key={r.vehicleId} className="flex items-center gap-2 py-1 border-b border-slate-100 last:border-b-0">
                <div className="w-36 shrink-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">{r.vehicleName}</div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    等 {r.waitMinutes}m · 禁行避让 {r.nightBanWaitMin}m · 延 {r.delayMinutes}m
                  </div>
                </div>
                <div className="flex-1 relative h-10 bg-slate-50 rounded border border-slate-200/80 overflow-hidden">
                  {/* Night Ban Shaded Zones */}
                  {banBands.map((band, bIdx) => {
                    const left = toPct(band.start);
                    const width = Math.max(0, toPct(band.end) - left);
                    return (
                      <div
                        key={bIdx}
                        className="absolute top-0 bottom-0 bg-slate-200/75 border-x border-rose-300/70 pointer-events-none"
                        style={{
                          left: `${left}%`,
                          width: `${width}%`,
                          backgroundImage:
                            'repeating-linear-gradient(-45deg, transparent, transparent 4px, rgba(225, 29, 72, 0.08) 4px, rgba(225, 29, 72, 0.08) 8px)',
                        }}
                        title={`城市配送夜间禁行时段 (${formatMinutes(nightBanStartMin)}–${formatMinutes(nightBanEndMin)})`}
                      />
                    );
                  })}

                  {/* Vertical Grid lines */}
                  {ticks.map((t) => (
                    <div
                      key={t}
                      className="absolute top-0 bottom-0 w-px bg-slate-200/60"
                      style={{ left: `${toPct(t)}%` }}
                    />
                  ))}

                  {filteredStops.map((s) => {
                    const twL = toPct(s.twStart);
                    const twW = Math.max(1, toPct(s.twEnd) - twL);
                    const svcL = toPct(s.serviceStartMin);
                    const svcW = Math.max(1.4, toPct(s.departureMin) - svcL);
                    const waitL = toPct(s.arrivalMin);
                    const waitW = s.waitMin > 0 ? Math.max(0.8, svcL - waitL) : 0;

                    const barColor =
                      s.status === '延误'
                        ? '#DC2626'
                        : s.status === '禁行规避'
                        ? '#7C3AED'
                        : s.status === '等待'
                        ? '#D97706'
                        : r.color;

                    return (
                      <React.Fragment key={s.customerId}>
                        {/* Target Window Bracket */}
                        <div
                          className="absolute top-1.5 h-7 border border-dashed border-slate-300 bg-white/60 rounded-sm pointer-events-none"
                          style={{ left: `${twL}%`, width: `${twW}%` }}
                        />
                        {/* Wait Buffer */}
                        {waitW > 0 && (
                          <div
                            className="absolute top-3.5 h-3 bg-amber-300/70 rounded-l-sm"
                            style={{ left: `${waitL}%`, width: `${waitW}%` }}
                            title={`${s.customerName} 提前等待 ${s.waitMin} 分钟`}
                          />
                        )}
                        {/* Service Block */}
                        <div
                          className="absolute top-2.5 h-5 rounded-sm flex items-center justify-center text-[9px] font-mono text-white font-semibold px-0.5 cursor-default shadow-xs"
                          style={{ left: `${svcL}%`, width: `${svcW}%`, backgroundColor: barColor }}
                          title={`${s.customerId} ${s.customerName} | 到达 ${formatMinutes(s.arrivalMin)} | 要求 ${formatMinutes(s.twStart)}-${formatMinutes(s.twEnd)} | 禁行规避 ${s.nightBanWaitMin}m | 状态: ${s.status}`}
                        >
                          {s.customerId}
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 pt-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-2.5 border border-dashed border-slate-400 bg-white" /> 客户时间窗 [e_i, l_i]
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-2.5 bg-blue-600 rounded-xs" /> 准时卸货
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-2.5 bg-amber-400 rounded-xs" /> 提前等待
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-2.5 bg-violet-600 rounded-xs" /> 夜间禁行自动规避
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-2.5 bg-red-600 rounded-xs" /> 超时延误
        </span>
        {nightBanEnabled && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-2.5 bg-slate-200 border border-rose-300 rounded-xs" /> 禁行时段 ({formatMinutes(nightBanStartMin)}–{formatMinutes(nightBanEndMin)})
          </span>
        )}
      </div>
    </div>
  );
};

/* 4. Algorithm Convergence Curve Chart */
export const ConvergenceCurveChart: React.FC<{
  data: ConvergencePoint[];
  height?: number;
}> = ({ data, height = 240 }) => {
  if (!data || data.length === 0) {
    return <div className="h-[240px] flex items-center justify-center text-sm text-slate-400">运行遗传算法或蚁群算法可查看实时迭代收敛曲线</div>;
  }

  const W = 640;
  const H = height;
  const PAD_L = 52;
  const PAD_R = 24;
  const PAD_T = 20;
  const PAD_B = 32;

  const allVals = data.flatMap((d) => [d.bestDistance, d.avgDistance]);
  const minV = Math.floor(Math.min(...allVals) * 0.96);
  const maxV = Math.ceil(Math.max(...allVals) * 1.04);
  const valSpan = Math.max(1, maxV - minV);
  const maxIter = Math.max(2, data[data.length - 1].iteration);

  const xOf = (iter: number) => PAD_L + ((iter - 1) / Math.max(1, maxIter - 1)) * (W - PAD_L - PAD_R);
  const yOf = (val: number) => H - PAD_B - ((val - minV) / valSpan) * (H - PAD_T - PAD_B);

  const bestPath = data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${xOf(d.iteration)} ${yOf(d.bestDistance)}`).join(' ');
  const avgPath = data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${xOf(d.iteration)} ${yOf(d.avgDistance)}`).join(' ');

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = minV + t * valSpan;
          const y = yOf(val);
          return (
            <g key={t}>
              <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke="#F1F5F9" strokeWidth={1} />
              <text x={PAD_L - 8} y={y + 3} textAnchor="end" className="fill-slate-400 text-[10px] font-mono tabular-nums">
                {val.toFixed(0)}
              </text>
            </g>
          );
        })}

        <path d={avgPath} fill="none" stroke="#94A3B8" strokeWidth={1.8} strokeDasharray="4 3" />
        <path d={bestPath} fill="none" stroke="#2563EB" strokeWidth={2.5} strokeLinejoin="round" />

        {data.map((d, idx) =>
          idx === data.length - 1 || idx === 0 ? (
            <circle key={d.iteration} cx={xOf(d.iteration)} cy={yOf(d.bestDistance)} r={3.5} fill="#2563EB" />
          ) : null
        )}

        <text x={PAD_L} y={H - 8} className="fill-slate-400 text-[10px] font-mono tabular-nums">
          Iter 1
        </text>
        <text x={W - PAD_R} y={H - 8} textAnchor="end" className="fill-slate-400 text-[10px] font-mono tabular-nums">
          Iter {maxIter}
        </text>
      </svg>
      <div className="flex items-center justify-end gap-5 text-xs text-slate-600 mt-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-4 h-0.5 bg-blue-600" /> 全局最优总里程 (km)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-4 h-0.5 border-b-2 border-dashed border-slate-400" /> 种群/蚁群平均里程
        </span>
      </div>
    </div>
  );
};

/* 5. Cost Breakdown Donut & Stacked Bar */
export const CostStructureChart: React.FC<{
  fixedCost: number;
  fuelCost: number;
  penaltyCost: number;
}> = ({ fixedCost, fuelCost, penaltyCost }) => {
  const total = Math.max(1, fixedCost + fuelCost + penaltyCost);
  const parts = [
    { label: '车辆固定启用成本', val: fixedCost, color: '#2563EB' },
    { label: '行驶燃油/能耗成本', val: fuelCost, color: '#0D9488' },
    { label: '时间窗延误惩罚', val: penaltyCost, color: '#DC2626' },
  ];

  return (
    <div className="space-y-4">
      <div className="h-4 w-full bg-slate-100 rounded-full overflow-hidden flex">
        {parts.map((p) => {
          const w = (p.val / total) * 100;
          if (w <= 0) return null;
          return (
            <div
              key={p.label}
              style={{ width: `${w}%`, backgroundColor: p.color }}
              className="h-full transition-all duration-300"
              title={`${p.label}: ¥${p.val.toFixed(2)} (${w.toFixed(1)}%)`}
            />
          );
        })}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {parts.map((p) => (
          <div key={p.label} className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="flex items-center gap-2 text-xs text-slate-600 mb-1">
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: p.color }} />
              <span>{p.label}</span>
            </div>
            <div className="text-base font-semibold font-mono tabular-nums text-slate-900">
              ¥{p.val.toFixed(1)}
              <span className="ml-1.5 text-xs font-normal text-slate-500">
                ({((p.val / total) * 100).toFixed(1)}%)
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* 6. Time-Space Trajectory & Stepwise Load Linkage Chart */
export const TimeSpaceLoadChart: React.FC<{
  routes: VehicleRoute[];
  startTimeMin: number;
  speedKmh: number;
  unitLabel: string;
  focusVehicleId?: string;
  onSelectVehicleId?: (id: string) => void;
  nightBanEnabled?: boolean;
  nightBanStartMin?: number;
  nightBanEndMin?: number;
}> = ({
  routes,
  startTimeMin,
  speedKmh,
  unitLabel,
  focusVehicleId,
  onSelectVehicleId,
  nightBanEnabled = false,
  nightBanStartMin = 1320,
  nightBanEndMin = 360,
}) => {
  const activeRoutes = routes.filter((r) => r.stops.length > 0);
  const [internalMode, setInternalMode] = useState<string>(focusVehicleId ?? 'ALL');
  const [prevFocus, setPrevFocus] = useState<string | undefined>(focusVehicleId);
  if (focusVehicleId !== prevFocus) {
    setPrevFocus(focusVehicleId);
    if (focusVehicleId) setInternalMode(focusVehicleId);
  }
  const [hoveredStop, setHoveredStop] = useState<{
    vehicleId: string;
    vehicleName: string;
    color: string;
    seq: number;
    customerId: string;
    customerName: string;
    cumDist: number;
    arrivalMin: number;
    departureMin: number;
    twStart: number;
    twEnd: number;
    demand: number;
    remainingLoad: number;
    capacity: number;
    waitMin: number;
    nightBanWaitMin: number;
    delayMin: number;
    status: string;
  } | null>(null);

  if (activeRoutes.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-slate-400">
        暂无有效配送路径，请先运行路径规划求解以生成时空轨线与载重联动图
      </div>
    );
  }

  const effectiveVehicleId =
    internalMode === 'ALL'
      ? 'ALL'
      : activeRoutes.find((r) => r.vehicleId === internalMode)?.vehicleId ?? 'ALL';

  const handleSelectMode = (val: string) => {
    setInternalMode(val);
    if (val !== 'ALL' && onSelectVehicleId) {
      onSelectVehicleId(val);
    }
  };

  // Build trajectory series for each active route
  const speedPerMin = Math.max(10, speedKmh) / 60;
  const routeSeries = activeRoutes.map((r) => {
    let cumDist = 0;
    let remLoad = r.totalLoad;
    const stopPts = r.stops.map((s, idx) => {
      cumDist += s.legDistanceKm;
      const beforeLoad = remLoad;
      remLoad = Math.max(0, Number((remLoad - s.demand).toFixed(1)));
      return {
        seq: idx + 1,
        stop: s,
        cumDist: Number(cumDist.toFixed(1)),
        beforeLoad,
        afterLoad: remLoad,
      };
    });
    const returnDist = Math.max(0, r.totalDistanceKm - cumDist);
    const lastDep = r.stops[r.stops.length - 1]?.departureMin ?? startTimeMin;
    const returnMin = Number((lastDep + returnDist / speedPerMin).toFixed(1));
    const firstStop = r.stops[0];
    const firstDriveMin = firstStop ? firstStop.legDistanceKm / speedPerMin : 0;
    const depTime = firstStop
      ? Math.max(startTimeMin, Number((firstStop.arrivalMin - firstStop.nightBanWaitMin - firstDriveMin).toFixed(1)))
      : startTimeMin;

    return {
      route: r,
      depTime,
      returnMin,
      totalDist: Number(r.totalDistanceKm.toFixed(1)),
      stopPts,
    };
  });

  const shownSeries =
    effectiveVehicleId === 'ALL'
      ? routeSeries
      : routeSeries.filter((s) => s.route.vehicleId === effectiveVehicleId);
  const focusSeries =
    effectiveVehicleId === 'ALL' ? routeSeries[0] : shownSeries[0] ?? routeSeries[0];

  const minAxis = Math.min(
    startTimeMin - 20,
    ...shownSeries.map((s) => s.depTime - 15),
    450
  );
  const maxAxis = Math.max(
    900,
    ...shownSeries.map((s) => s.returnMin + 30)
  );
  const timeSpan = Math.max(60, maxAxis - minAxis);
  const maxDist = Math.max(10, ...shownSeries.map((s) => s.totalDist));
  const maxCap = Math.max(
    10,
    ...shownSeries.map((s) => Math.max(s.route.capacity, s.route.totalLoad))
  );

  const W = 820;
  const PAD_L = 56;
  const PAD_R = 24;
  const TOP_Y1 = 18;
  const TOP_Y2 = 216;
  const BOT_Y1 = 256;
  const BOT_Y2 = 368;
  const H = 398;
  const INNER_W = W - PAD_L - PAD_R;

  const xOf = (t: number) => PAD_L + ((t - minAxis) / timeSpan) * INNER_W;
  const yDistOf = (d: number) => TOP_Y2 - (d / maxDist) * (TOP_Y2 - TOP_Y1);
  const yLoadOf = (load: number) => BOT_Y2 - (load / maxCap) * (BOT_Y2 - BOT_Y1);

  const ticks: number[] = [];
  const tickStep = timeSpan > 720 ? 120 : 60;
  for (let t = Math.ceil(minAxis / tickStep) * tickStep; t <= maxAxis; t += tickStep) {
    ticks.push(t);
  }

  // Nocturnal ban shading intervals
  const banBands: Array<{ start: number; end: number }> = [];
  if (nightBanEnabled && nightBanStartMin !== nightBanEndMin) {
    for (let dayOffset = -1440; dayOffset <= 1440; dayOffset += 1440) {
      const s = dayOffset + nightBanStartMin;
      const e =
        nightBanStartMin > nightBanEndMin
          ? dayOffset + 1440 + nightBanEndMin
          : dayOffset + nightBanEndMin;
      if (e > minAxis && s < maxAxis) {
        banBands.push({ start: Math.max(minAxis, s), end: Math.min(maxAxis, e) });
      }
    }
  }

  return (
    <div className="space-y-3">
      {/* Mode & Vehicle Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          <button
            onClick={() => handleSelectMode('ALL')}
            className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
              effectiveVehicleId === 'ALL'
                ? 'bg-white text-slate-900 shadow-xs font-medium'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            全车队对比 ({routeSeries.length})
          </button>
          {routeSeries.map(({ route }) => (
            <button
              key={route.vehicleId}
              onClick={() => handleSelectMode(route.vehicleId)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                effectiveVehicleId === route.vehicleId
                  ? 'bg-white text-slate-900 shadow-xs font-medium'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: route.color }} />
              {route.vehicleName}
            </button>
          ))}
        </div>

        {hoveredStop ? (
          <div className="text-xs font-mono tabular-nums text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1">
            {hoveredStop.vehicleName} #{hoveredStop.seq} · {hoveredStop.customerId} {hoveredStop.customerName} · 到达{' '}
            {formatMinutes(hoveredStop.arrivalMin)} · 累计 {hoveredStop.cumDist} km · 余载{' '}
            {hoveredStop.remainingLoad}/{hoveredStop.capacity} {unitLabel}
            {hoveredStop.nightBanWaitMin > 0 ? ` · 禁行避让 ${hoveredStop.nightBanWaitMin}m` : ''}
            {hoveredStop.delayMin > 0 ? ` · 延误 +${hoveredStop.delayMin}m` : ''}
          </div>
        ) : (
          <div className="text-[11px] text-slate-500">
            悬停任意停靠节点可联动定位“时刻-里程轨线”与“阶梯剩余载重”
          </div>
        )}
      </div>

      {/* Synchronized Dual-Panel SVG */}
      <div className="w-full overflow-x-auto border border-slate-200 rounded-xl bg-white p-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[680px] h-auto select-none">
          {/* Nocturnal Ban Vertical Zones across both panels */}
          {banBands.map((band, bIdx) => {
            const bx = xOf(band.start);
            const bw = Math.max(0, xOf(band.end) - bx);
            return (
              <g key={bIdx}>
                <rect
                  x={bx}
                  y={TOP_Y1}
                  width={bw}
                  height={TOP_Y2 - TOP_Y1}
                  fill="rgba(124, 58, 237, 0.08)"
                />
                <rect
                  x={bx}
                  y={BOT_Y1}
                  width={bw}
                  height={BOT_Y2 - BOT_Y1}
                  fill="rgba(124, 58, 237, 0.08)"
                />
                <text
                  x={bx + bw / 2}
                  y={TOP_Y1 + 12}
                  textAnchor="middle"
                  className="fill-violet-700 text-[9px] font-medium"
                >
                  夜间禁行时段
                </text>
              </g>
            );
          })}

          {/* Vertical Time Gridlines */}
          {ticks.map((t) => {
            const x = xOf(t);
            return (
              <g key={t}>
                <line x1={x} y1={TOP_Y1} x2={x} y2={TOP_Y2} stroke="#F1F5F9" strokeWidth={1} />
                <line x1={x} y1={BOT_Y1} x2={x} y2={BOT_Y2} stroke="#F1F5F9" strokeWidth={1} />
                <text
                  x={x}
                  y={BOT_Y2 + 16}
                  textAnchor="middle"
                  className="fill-slate-400 text-[10px] font-mono tabular-nums"
                >
                  {formatMinutes(t)}
                </text>
              </g>
            );
          })}

          {/* Upper Panel Y-Axis (Cumulative Distance km) */}
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const dVal = maxDist * frac;
            const y = yDistOf(dVal);
            return (
              <g key={frac}>
                <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke="#F1F5F9" strokeWidth={1} />
                <text
                  x={PAD_L - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[9px] font-mono tabular-nums"
                >
                  {dVal.toFixed(0)}km
                </text>
              </g>
            );
          })}

          {/* Lower Panel Y-Axis (Remaining Load) */}
          {[0, 0.5, 1].map((frac) => {
            const lVal = maxCap * frac;
            const y = yLoadOf(lVal);
            return (
              <g key={frac}>
                <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke="#F1F5F9" strokeWidth={1} />
                <text
                  x={PAD_L - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[9px] font-mono tabular-nums"
                >
                  {lVal.toFixed(0)}
                </text>
              </g>
            );
          })}

          {/* Panel Headers & Frame Lines */}
          <text x={PAD_L + 4} y={TOP_Y1 - 4} className="fill-slate-600 text-[10px] font-semibold">
            上栏 · 车次时空轨线（纵轴：累计行驶里程 km · 斜率=车速 · 水平线=停靠/等待/避让）
          </text>
          <text x={PAD_L + 4} y={BOT_Y1 - 6} className="fill-slate-600 text-[10px] font-semibold">
            下栏 · 随时间同步递减的阶梯载重曲线 ({unitLabel})
          </text>
          <rect
            x={PAD_L}
            y={TOP_Y1}
            width={INNER_W}
            height={TOP_Y2 - TOP_Y1}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth={1}
          />
          <rect
            x={PAD_L}
            y={BOT_Y1}
            width={INNER_W}
            height={BOT_Y2 - BOT_Y1}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth={1}
          />

          {/* Rated Capacity Reference Line in Lower Panel (Single Vehicle or Max Fleet Cap) */}
          {(() => {
            const capRef = focusSeries.route.capacity;
            const yCap = yLoadOf(capRef);
            return (
              <g>
                <line
                  x1={PAD_L}
                  y1={yCap}
                  x2={W - PAD_R}
                  y2={yCap}
                  stroke="#DC2626"
                  strokeOpacity={0.5}
                  strokeWidth={1}
                  strokeDasharray="4 3"
                />
                <text
                  x={W - PAD_R - 4}
                  y={yCap - 3}
                  textAnchor="end"
                  className="fill-red-600 text-[9px] font-mono tabular-nums"
                >
                  {effectiveVehicleId === 'ALL' ? '参考额定载重' : `${focusSeries.route.vehicleName} 载重上限`} {capRef} {unitLabel}
                </text>
              </g>
            );
          })()}

          {/* Hover Vertical Crosshair */}
          {hoveredStop && (
            <line
              x1={xOf(hoveredStop.arrivalMin)}
              y1={TOP_Y1}
              x2={xOf(hoveredStop.arrivalMin)}
              y2={BOT_Y2}
              stroke="#0F172A"
              strokeOpacity={0.25}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          )}

          {/* Render Time-Space Trajectories & Stepwise Load Curves */}
          {shownSeries.map((ser) => {
            const { route, depTime, returnMin, totalDist, stopPts } = ser;
            const isDim =
              hoveredStop !== null && hoveredStop.vehicleId !== route.vehicleId;

            // Build time-space polyline vertices (solid service + loaded travel, excluding empty return)
            const tsPts: Array<{ x: number; y: number }> = [
              { x: xOf(depTime), y: yDistOf(0) },
            ];
            const curfewDwellSegments: Array<{ x1: number; x2: number; y: number }> = [];
            let prevDist = 0;
            let prevDep = depTime;
            stopPts.forEach((pt) => {
              const s = pt.stop;
              const yStop = yDistOf(pt.cumDist);
              const legDriveMin = s.legDistanceKm / speedPerMin;
              if (s.nightBanWaitMin > 0) {
                const resumeMin = Math.max(prevDep, s.arrivalMin - legDriveMin);
                const dwellStart = Math.max(prevDep, resumeMin - s.nightBanWaitMin);
                const yPrev = yDistOf(prevDist);
                tsPts.push({ x: xOf(dwellStart), y: yPrev });
                tsPts.push({ x: xOf(resumeMin), y: yPrev });
                curfewDwellSegments.push({ x1: xOf(dwellStart), x2: xOf(resumeMin), y: yPrev });
              }
              tsPts.push({ x: xOf(s.arrivalMin), y: yStop });
              if (s.serviceStartMin > s.arrivalMin) {
                tsPts.push({ x: xOf(s.serviceStartMin), y: yStop });
              }
              tsPts.push({ x: xOf(s.departureMin), y: yStop });
              prevDist = pt.cumDist;
              prevDep = s.departureMin;
            });
            const tsPath = tsPts
              .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
              .join(' ');

            // Build stepwise load curve vertices
            const loadPts: Array<{ x: number; y: number }> = [
              { x: xOf(depTime), y: yLoadOf(route.totalLoad) },
            ];
            stopPts.forEach((pt) => {
              const s = pt.stop;
              loadPts.push({ x: xOf(s.serviceStartMin), y: yLoadOf(pt.beforeLoad) });
              loadPts.push({ x: xOf(s.departureMin), y: yLoadOf(pt.afterLoad) });
            });
            loadPts.push({ x: xOf(returnMin), y: yLoadOf(0) });
            const loadPath = loadPts
              .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
              .join(' ');
            const loadArea = `${loadPath} L ${xOf(returnMin).toFixed(1)} ${yLoadOf(0).toFixed(1)} L ${xOf(depTime).toFixed(1)} ${yLoadOf(0).toFixed(1)} Z`;

            const lastPt = stopPts[stopPts.length - 1];
            const emptyReturnStart = lastPt ? lastPt.stop.departureMin : depTime;

            return (
              <g key={route.vehicleId} opacity={isDim ? 0.25 : 1}>
                {/* Lower panel subtle load area when single vehicle or hovered */}
                {(effectiveVehicleId !== 'ALL' || hoveredStop?.vehicleId === route.vehicleId) && (
                  <path d={loadArea} fill={route.color} fillOpacity={0.12} />
                )}

                {/* Empty return leg highlight in upper panel */}
                {lastPt && (
                  <line
                    x1={xOf(emptyReturnStart)}
                    y1={yDistOf(lastPt.cumDist)}
                    x2={xOf(returnMin)}
                    y2={yDistOf(totalDist)}
                    stroke={route.color}
                    strokeWidth={2}
                    strokeDasharray="4 3"
                    strokeOpacity={0.75}
                  />
                )}

                {/* Main Time-Space Trajectory */}
                <path
                  d={tsPath}
                  fill="none"
                  stroke={route.color}
                  strokeWidth={effectiveVehicleId === 'ALL' ? 2 : 2.5}
                  strokeLinejoin="round"
                />

                {/* Curfew Dwell Plateau Highlights */}
                {curfewDwellSegments.map((seg, sIdx) => (
                  <line
                    key={`curfew-${sIdx}`}
                    x1={seg.x1}
                    y1={seg.y}
                    x2={seg.x2}
                    y2={seg.y}
                    stroke="#7C3AED"
                    strokeWidth={3.5}
                    strokeLinecap="round"
                  />
                ))}

                {/* Lower Panel Stepwise Load Line */}
                <path
                  d={loadPath}
                  fill="none"
                  stroke={route.color}
                  strokeWidth={effectiveVehicleId === 'ALL' ? 1.8 : 2.4}
                  strokeLinejoin="round"
                />

                {/* Customer Time Windows & Interactive Stop Nodes */}
                {stopPts.map((pt) => {
                  const s = pt.stop;
                  const yStop = yDistOf(pt.cumDist);
                  const xArr = xOf(s.arrivalMin);
                  const xDep = xOf(s.departureMin);
                  const xTw1 = Math.max(PAD_L, xOf(s.twStart));
                  const xTw2 = Math.min(W - PAD_R, xOf(s.twEnd));
                  const nodeColor =
                    s.status === '延误'
                      ? '#DC2626'
                      : s.status === '禁行规避'
                      ? '#7C3AED'
                      : s.status === '等待'
                      ? '#D97706'
                      : route.color;
                  const isHov =
                    hoveredStop?.vehicleId === route.vehicleId &&
                    hoveredStop?.customerId === s.customerId;

                  return (
                    <g key={s.customerId}>
                      {/* Time Window Bracket at Stop Height */}
                      {xTw2 > xTw1 && (
                        <line
                          x1={xTw1}
                          y1={yStop}
                          x2={xTw2}
                          y2={yStop}
                          stroke="#94A3B8"
                          strokeOpacity={effectiveVehicleId === 'ALL' ? 0.35 : 0.65}
                          strokeWidth={4}
                          strokeLinecap="round"
                        />
                      )}
                      {/* Wait / Curfew Dwell Highlight */}
                      {s.waitMin > 0 && (
                        <line
                          x1={xArr}
                          y1={yStop}
                          x2={xOf(s.serviceStartMin)}
                          y2={yStop}
                          stroke="#D97706"
                          strokeWidth={3.5}
                        />
                      )}
                      {/* Stop Node Marker on Trajectory */}
                      <circle
                        cx={xArr}
                        cy={yStop}
                        r={isHov ? 5.5 : 3.8}
                        fill={nodeColor}
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                        className="cursor-pointer"
                        onMouseEnter={() =>
                          setHoveredStop({
                            vehicleId: route.vehicleId,
                            vehicleName: route.vehicleName,
                            color: route.color,
                            seq: pt.seq,
                            customerId: s.customerId,
                            customerName: s.customerName,
                            cumDist: pt.cumDist,
                            arrivalMin: s.arrivalMin,
                            departureMin: s.departureMin,
                            twStart: s.twStart,
                            twEnd: s.twEnd,
                            demand: s.demand,
                            remainingLoad: pt.afterLoad,
                            capacity: route.capacity,
                            waitMin: s.waitMin,
                            nightBanWaitMin: s.nightBanWaitMin,
                            delayMin: s.delayMin,
                            status: s.status,
                          })
                        }
                        onMouseLeave={() => setHoveredStop(null)}
                      />
                      {/* Corresponding Load Drop Marker in Lower Panel */}
                      <circle
                        cx={xDep}
                        cy={yLoadOf(pt.afterLoad)}
                        r={isHov ? 4.5 : 2.8}
                        fill={nodeColor}
                        stroke="#FFFFFF"
                        strokeWidth={1}
                        className="cursor-pointer"
                        onMouseEnter={() =>
                          setHoveredStop({
                            vehicleId: route.vehicleId,
                            vehicleName: route.vehicleName,
                            color: route.color,
                            seq: pt.seq,
                            customerId: s.customerId,
                            customerName: s.customerName,
                            cumDist: pt.cumDist,
                            arrivalMin: s.arrivalMin,
                            departureMin: s.departureMin,
                            twStart: s.twStart,
                            twEnd: s.twEnd,
                            demand: s.demand,
                            remainingLoad: pt.afterLoad,
                            capacity: route.capacity,
                            waitMin: s.waitMin,
                            nightBanWaitMin: s.nightBanWaitMin,
                            delayMin: s.delayMin,
                            status: s.status,
                          })
                        }
                        onMouseLeave={() => setHoveredStop(null)}
                      />
                      {/* Show ID labels in single-vehicle mode */}
                      {effectiveVehicleId !== 'ALL' && (
                        <text
                          x={xArr}
                          y={yStop - 7}
                          textAnchor="middle"
                          className="fill-slate-700 text-[8.5px] font-mono pointer-events-none"
                        >
                          {s.customerId}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-4 h-1 rounded bg-slate-300" /> 客户时间窗范围 [e_i, l_i]
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-0.5 bg-amber-500" /> 早到等待停滞段
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-4 border-b-2 border-dashed border-blue-600" /> 卸空返仓空驶段
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-violet-600" /> 禁行等待拐点
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-600" /> 超时延误节点
        </span>
      </div>
    </div>
  );
};

