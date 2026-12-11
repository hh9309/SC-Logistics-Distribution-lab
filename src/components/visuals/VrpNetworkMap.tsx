import React, { useRef, useState } from 'react';
import { CustomerNode, Depot, DistanceMetric, VehicleRoute } from '../../types/vrp';
import { formatMinutes } from '../../utils/vrpSolver';

interface AnimatedTruck {
  vehicleId: string;
  vehicleName: string;
  x: number;
  y: number;
  color: string;
  progressText: string;
}

interface NightBanOverlayInfo {
  enabled: boolean;
  startMin: number;
  endMin: number;
  totalWaitMin: number;
  avoidedStops?: number;
}

interface VrpNetworkMapProps {
  depots: Depot[];
  customers: CustomerNode[];
  routes?: VehicleRoute[];
  selectedVehicleId?: string | 'ALL';
  selectedCustomerId?: string | null;
  highlightDelayOnly?: boolean;
  showLabels?: boolean;
  showGrid?: boolean;
  showNightBanZone?: boolean;
  showDemandHeatmap?: boolean;
  showIsochrones?: boolean;
  speedKmh?: number;
  metric?: DistanceMetric;
  tortuosity?: number;
  nightBanInfo?: NightBanOverlayInfo;
  interactiveDrag?: boolean;
  clickToAddMode?: boolean;
  animatedTrucks?: AnimatedTruck[];
  unitLabel?: string;
  onSelectCustomer?: (id: string | null) => void;
  onMoveCustomer?: (id: string, x: number, y: number) => void;
  onMoveDepot?: (id: string, x: number, y: number) => void;
  onCanvasClickAdd?: (x: number, y: number) => void;
  heightClass?: string;
}

export const VrpNetworkMap: React.FC<VrpNetworkMapProps> = ({
  depots,
  customers,
  routes = [],
  selectedVehicleId = 'ALL',
  selectedCustomerId = null,
  highlightDelayOnly = false,
  showLabels = true,
  showGrid = true,
  showNightBanZone = true,
  showDemandHeatmap = false,
  showIsochrones = false,
  speedKmh = 38,
  metric = 'euclidean',
  tortuosity = 1.22,
  nightBanInfo,
  interactiveDrag = false,
  clickToAddMode = false,
  animatedTrucks = [],
  unitLabel = '件',
  onSelectCustomer,
  onMoveCustomer,
  onMoveDepot,
  onCanvasClickAdd,
  heightClass = 'h-[460px]',
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState<{ kind: 'customer' | 'depot'; id: string } | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const PAD = 48;
  const SIZE = 760;
  const INNER = SIZE - PAD * 2;

  const toPxX = (x: number) => PAD + (x / 100) * INNER;
  const toPxY = (y: number) => SIZE - PAD - (y / 100) * INNER;

  const toDomainCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 50, y: 50 };
    const rect = svg.getBoundingClientRect();
    const normX = ((clientX - rect.left) / rect.width) * SIZE;
    const normY = ((clientY - rect.top) / rect.height) * SIZE;
    const x = Math.max(2, Math.min(98, ((normX - PAD) / INNER) * 100));
    const y = Math.max(2, Math.min(98, ((SIZE - PAD - normY) / INNER) * 100));
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging || !interactiveDrag) return;
    const { x, y } = toDomainCoords(e.clientX, e.clientY);
    if (dragging.kind === 'customer' && onMoveCustomer) {
      onMoveCustomer(dragging.id, x, y);
    } else if (dragging.kind === 'depot' && onMoveDepot) {
      onMoveDepot(dragging.id, x, y);
    }
  };

  const handlePointerUp = () => {
    setDragging(null);
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (clickToAddMode && onCanvasClickAdd) {
      const { x, y } = toDomainCoords(e.clientX, e.clientY);
      onCanvasClickAdd(x, y);
    }
  };

  // Map stop statuses from active routes
  const stopStatusMap = new Map<
    string,
    {
      status: '准时' | '等待' | '延误' | '禁行规避';
      color: string;
      seq: number;
      vehicleName: string;
      arrivalMin: number;
      nightBanWaitMin: number;
    }
  >();
  routes.forEach((r) => {
    r.stops.forEach((s, idx) => {
      stopStatusMap.set(s.customerId, {
        status: s.status,
        color: r.color,
        seq: idx + 1,
        vehicleName: r.vehicleName,
        arrivalMin: s.arrivalMin,
        nightBanWaitMin: s.nightBanWaitMin,
      });
    });
  });

  const visibleRoutes = routes.filter((r) => {
    if (selectedVehicleId !== 'ALL' && r.vehicleId !== selectedVehicleId) return false;
    if (highlightDelayOnly && r.delayMinutes <= 0) return false;
    return r.stops.length > 0;
  });

  // Compute nocturnal curfew coverage zone (affected stops + core urban cluster)
  const nightBanEnabledOverlay = Boolean(nightBanInfo?.enabled && showNightBanZone);
  const banAffectedCusts = nightBanEnabledOverlay
    ? customers.filter((c) => stopStatusMap.get(c.id)?.status === '禁行规避')
    : [];
  const coreZoneCusts = nightBanEnabledOverlay
    ? (banAffectedCusts.length > 0
        ? banAffectedCusts
        : customers.filter(
            (c) =>
              c.zone.includes('核心') ||
              c.zone.includes('中心') ||
              c.zone.includes('城区') ||
              c.zone.includes('街道')
          ))
    : [];
  const banClusterCusts = coreZoneCusts.length > 0 ? coreZoneCusts : customers.slice(0, 6);
  const banCenter =
    nightBanEnabledOverlay && banClusterCusts.length > 0
      ? (() => {
          const mx = banClusterCusts.reduce((s, c) => s + c.x, 0) / banClusterCusts.length;
          const my = banClusterCusts.reduce((s, c) => s + c.y, 0) / banClusterCusts.length;
          const maxR = Math.max(
            14,
            ...banClusterCusts.map((c) => Math.hypot(c.x - mx, c.y - my) + 5)
          );
          return {
            cx: toPxX(mx),
            cy: toPxY(my),
            rPx: Math.min(INNER * 0.44, (maxR / 100) * INNER),
          };
        })()
      : null;

  const hoveredCust = hoveredId ? customers.find((c) => c.id === hoveredId) : null;
  const hoveredStop = hoveredId ? stopStatusMap.get(hoveredId) : null;
  const maxDemand = Math.max(1, ...customers.map((c) => c.demand));
  const isochroneSteps = [
    { min: 60, stroke: '#0EA5E9', fill: 'rgba(14, 165, 233, 0.04)', dash: '5 4' },
    { min: 30, stroke: '#0D9488', fill: 'rgba(13, 148, 136, 0.06)', dash: '4 3' },
    { min: 15, stroke: '#059669', fill: 'rgba(5, 150, 105, 0.08)', dash: 'none' },
  ];

  return (
    <div className={`relative w-full ${heightClass} bg-white border border-slate-200 rounded-xl overflow-hidden select-none`}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        preserveAspectRatio="xMidYMid meet"
        className={`w-full h-full ${clickToAddMode ? 'cursor-crosshair' : interactiveDrag ? 'cursor-grab' : 'cursor-default'}`}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onClick={handleSvgClick}
      >
        <defs>
          <clipPath id="map-plot-clip">
            <rect x={PAD} y={PAD} width={INNER} height={INNER} />
          </clipPath>
          <radialGradient id="heat-high" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#EA580C" stopOpacity="0.46" />
            <stop offset="55%" stopColor="#F97316" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#F97316" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="heat-mid" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.38" />
            <stop offset="60%" stopColor="#FBBF24" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#FBBF24" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="heat-low" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.30" />
            <stop offset="60%" stopColor="#60A5FA" stopOpacity="0.11" />
            <stop offset="100%" stopColor="#60A5FA" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="heat-delay" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#DC2626" stopOpacity="0.52" />
            <stop offset="55%" stopColor="#EF4444" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#EF4444" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="heat-ban" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#7C3AED" stopOpacity="0.45" />
            <stop offset="55%" stopColor="#8B5CF6" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
          </radialGradient>
          <marker
            id="route-arrow"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#64748B" opacity="0.65" />
          </marker>
        </defs>

        {/* Coordinate Grid */}
        {showGrid && (
          <g>
            {[0, 20, 40, 60, 80, 100].map((v) => (
              <g key={v}>
                <line
                  x1={toPxX(v)}
                  y1={PAD}
                  x2={toPxX(v)}
                  y2={SIZE - PAD}
                  stroke="#F1F5F9"
                  strokeWidth={v === 0 || v === 100 ? 1.5 : 1}
                />
                <line
                  x1={PAD}
                  y1={toPxY(v)}
                  x2={SIZE - PAD}
                  y2={toPxY(v)}
                  stroke="#F1F5F9"
                  strokeWidth={v === 0 || v === 100 ? 1.5 : 1}
                />
                <text
                  x={toPxX(v)}
                  y={SIZE - PAD + 18}
                  textAnchor="middle"
                  className="fill-slate-400 text-[10px] font-mono tabular-nums"
                >
                  {v}km
                </text>
                <text
                  x={PAD - 10}
                  y={toPxY(v) + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono tabular-nums"
                >
                  {v}
                </text>
              </g>
            ))}
          </g>
        )}

        {/* Service Isochrones Overlay (15 / 30 / 60 min Reachability Contours) */}
        {showIsochrones && (
          <g clipPath="url(#map-plot-clip)" className="pointer-events-none">
            {depots.map((d, dIdx) => {
              const dx = toPxX(d.x);
              const dy = toPxY(d.y);
              return (
                <g key={`iso-${d.id}`}>
                  {isochroneSteps.map((step) => {
                    const radiusKm = (Math.max(10, speedKmh) * (step.min / 60)) / Math.max(1, tortuosity);
                    const rPx = (radiusKm / 100) * INNER;
                    return (
                      <g key={step.min}>
                        {metric === 'manhattan' ? (
                          <polygon
                            points={`${dx},${dy - rPx} ${dx + rPx},${dy} ${dx},${dy + rPx} ${dx - rPx},${dy}`}
                            fill={step.fill}
                            stroke={step.stroke}
                            strokeOpacity={0.55}
                            strokeWidth={1.2}
                            strokeDasharray={step.dash === 'none' ? undefined : step.dash}
                          />
                        ) : (
                          <circle
                            cx={dx}
                            cy={dy}
                            r={rPx}
                            fill={step.fill}
                            stroke={step.stroke}
                            strokeOpacity={0.55}
                            strokeWidth={1.2}
                            strokeDasharray={step.dash === 'none' ? undefined : step.dash}
                          />
                        )}
                        {(dIdx === 0 || step.min === 30) && (
                          <text
                            x={dx}
                            y={Math.max(PAD + 12, dy - rPx + 12)}
                            textAnchor="middle"
                            className="text-[9.5px] font-mono tabular-nums font-medium"
                            fill={step.stroke}
                          >
                            {step.min}m ({radiusKm.toFixed(1)}km)
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </g>
        )}

        {/* Demand Heatmap Bubbles Overlay */}
        {showDemandHeatmap && (
          <g clipPath="url(#map-plot-clip)" className="pointer-events-none">
            {customers.map((c) => {
              const cx = toPxX(c.x);
              const cy = toPxY(c.y);
              const stopInfo = stopStatusMap.get(c.id);
              const ratio = Math.max(0.1, c.demand / maxDemand);
              const heatRadius = 18 + Math.sqrt(ratio) * 30;
              const gradId =
                stopInfo?.status === '延误'
                  ? 'heat-delay'
                  : stopInfo?.status === '禁行规避'
                  ? 'heat-ban'
                  : ratio >= 0.72 || c.priority === '加急'
                  ? 'heat-high'
                  : ratio >= 0.45
                  ? 'heat-mid'
                  : 'heat-low';
              return (
                <g key={`heat-${c.id}`}>
                  <circle cx={cx} cy={cy} r={heatRadius} fill={`url(#${gradId})`} />
                  {stopInfo?.status === '延误' && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={heatRadius * 0.68}
                      fill="none"
                      stroke="#DC2626"
                      strokeOpacity={0.4}
                      strokeWidth={1}
                      strokeDasharray="2 2"
                    />
                  )}
                </g>
              );
            })}
          </g>
        )}

        {/* Nocturnal Curfew Coverage Zone */}
        {nightBanEnabledOverlay && banCenter && (
          <g className="pointer-events-none">
            <circle
              cx={banCenter.cx}
              cy={banCenter.cy}
              r={banCenter.rPx}
              fill="rgba(124, 58, 237, 0.06)"
              stroke="#7C3AED"
              strokeOpacity={0.45}
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
            <text
              x={banCenter.cx}
              y={Math.max(PAD + 14, banCenter.cy - banCenter.rPx + 16)}
              textAnchor="middle"
              className="fill-violet-700 text-[10px] font-medium"
            >
              夜间禁行管控覆盖范围 ({formatMinutes(nightBanInfo!.startMin)}–{formatMinutes(nightBanInfo!.endMin)})
            </text>
            {banAffectedCusts.map((c) => (
              <circle
                key={`ban-zone-${c.id}`}
                cx={toPxX(c.x)}
                cy={toPxY(c.y)}
                r={26}
                fill="rgba(124, 58, 237, 0.11)"
                stroke="#7C3AED"
                strokeOpacity={0.55}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            ))}
          </g>
        )}

        {/* Route Polylines */}
        {visibleRoutes.map((route) => {
          const depot = depots.find((d) => d.id === route.depotId) ?? depots[0];
          const pts = [
            { x: toPxX(depot.x), y: toPxY(depot.y) },
            ...route.stops.map((s) => ({ x: toPxX(s.x), y: toPxY(s.y) })),
            { x: toPxX(depot.x), y: toPxY(depot.y) },
          ];
          const dAttr = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
          return (
            <g key={route.vehicleId}>
              {/* Highlighted nocturnal curfew avoidance corridor segments */}
              {nightBanEnabledOverlay &&
                route.stops.map((s, sIdx) => {
                  if (s.nightBanWaitMin <= 0 && s.status !== '禁行规避') return null;
                  const pFrom = pts[sIdx];
                  const pTo = pts[sIdx + 1];
                  return (
                    <line
                      key={`ban-leg-${route.vehicleId}-${s.customerId}`}
                      x1={pFrom.x}
                      y1={pFrom.y}
                      x2={pTo.x}
                      y2={pTo.y}
                      stroke="#7C3AED"
                      strokeOpacity={0.28}
                      strokeWidth={9}
                      strokeLinecap="round"
                    />
                  );
                })}
              <path
                d={dAttr}
                fill="none"
                stroke={route.color}
                strokeWidth={selectedVehicleId === route.vehicleId ? 3 : 2.1}
                strokeOpacity={selectedVehicleId === 'ALL' || selectedVehicleId === route.vehicleId ? 0.85 : 0.2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {/* Directional mid-leg ticks */}
              {pts.slice(0, -1).map((p, idx) => {
                const next = pts[idx + 1];
                const mx = (p.x + next.x) / 2;
                const my = (p.y + next.y) / 2;
                const angle = (Math.atan2(next.y - p.y, next.x - p.x) * 180) / Math.PI;
                return (
                  <polygon
                    key={idx}
                    points="-4,-3 5,0 -4,3"
                    fill={route.color}
                    opacity={0.85}
                    transform={`translate(${mx}, ${my}) rotate(${angle})`}
                  />
                );
              })}
            </g>
          );
        })}

        {/* Customer Nodes */}
        {customers.map((c) => {
          const cx = toPxX(c.x);
          const cy = toPxY(c.y);
          const stopInfo = stopStatusMap.get(c.id);
          const isSelected = selectedCustomerId === c.id;
          const isDelayed = stopInfo?.status === '延误';
          const isWait = stopInfo?.status === '等待';
          const isBanAvoid = stopInfo?.status === '禁行规避';
          const dimmed =
            (selectedVehicleId !== 'ALL' && stopInfo && !visibleRoutes.some((r) => r.stops.some((s) => s.customerId === c.id))) ||
            (highlightDelayOnly && !isDelayed);

          const nodeColor = isDelayed
            ? '#DC2626'
            : stopInfo?.color ?? (c.priority === '加急' ? '#D97706' : '#475569');

          const rSize = Math.max(6, Math.min(12, 5.5 + Math.sqrt(c.demand) * 0.45));

          return (
            <g
              key={c.id}
              opacity={dimmed ? 0.22 : 1}
              className="cursor-pointer"
              onPointerDown={(e) => {
                if (interactiveDrag) {
                  e.stopPropagation();
                  setDragging({ kind: 'customer', id: c.id });
                }
              }}
              onClick={(e) => {
                e.stopPropagation();
                onSelectCustomer?.(c.id);
              }}
              onMouseEnter={() => setHoveredId(c.id)}
              onMouseLeave={() => setHoveredId(null)}
            >
              {isSelected && (
                <circle cx={cx} cy={cy} r={rSize + 6} fill="none" stroke="#2563EB" strokeWidth={2} />
              )}
              {isDelayed && (
                <circle cx={cx} cy={cy} r={rSize + 4} fill="none" stroke="#DC2626" strokeWidth={1.5} strokeDasharray="3 2" />
              )}
              {isBanAvoid && !isDelayed && (
                <circle cx={cx} cy={cy} r={rSize + 4} fill="none" stroke="#7C3AED" strokeWidth={1.5} strokeDasharray="3 2" />
              )}
              {isWait && !isDelayed && !isBanAvoid && (
                <circle cx={cx} cy={cy} r={rSize + 3} fill="none" stroke="#D97706" strokeWidth={1.2} strokeDasharray="2 2" />
              )}
              <circle
                cx={cx}
                cy={cy}
                r={rSize}
                fill={stopInfo ? nodeColor : '#FFFFFF'}
                stroke={nodeColor}
                strokeWidth={2}
              />
              {stopInfo && (
                <text
                  x={cx}
                  y={cy + 3.5}
                  textAnchor="middle"
                  className="fill-white text-[9px] font-mono font-semibold tabular-nums pointer-events-none"
                >
                  {stopInfo.seq}
                </text>
              )}
              {showLabels && (
                <text
                  x={cx}
                  y={cy - rSize - 5}
                  textAnchor="middle"
                  className="fill-slate-700 text-[10px] font-medium pointer-events-none"
                >
                  {c.id} {c.name.slice(0, 6)}
                </text>
              )}
            </g>
          );
        })}

        {/* Depots */}
        {depots.map((d) => {
          const dx = toPxX(d.x);
          const dy = toPxY(d.y);
          return (
            <g
              key={d.id}
              className={interactiveDrag ? 'cursor-grab' : 'cursor-default'}
              onPointerDown={(e) => {
                if (interactiveDrag) {
                  e.stopPropagation();
                  setDragging({ kind: 'depot', id: d.id });
                }
              }}
            >
              <rect
                x={dx - 11}
                y={dy - 11}
                width={22}
                height={22}
                rx={5}
                fill="#0F172A"
                stroke="#FFFFFF"
                strokeWidth={2}
              />
              <text
                x={dx}
                y={dy + 3.5}
                textAnchor="middle"
                className="fill-white text-[9px] font-mono font-bold pointer-events-none"
              >
                仓
              </text>
              <text
                x={dx}
                y={dy + 25}
                textAnchor="middle"
                className="fill-slate-900 text-[11px] font-semibold pointer-events-none"
              >
                {d.name}
              </text>
            </g>
          );
        })}

        {/* Animated Simulation Trucks */}
        {animatedTrucks.map((t) => {
          const tx = toPxX(t.x);
          const ty = toPxY(t.y);
          return (
            <g key={t.vehicleId} transform={`translate(${tx}, ${ty})`}>
              <circle r={9} fill={t.color} stroke="#FFFFFF" strokeWidth={2.5} />
              <text
                y={-13}
                textAnchor="middle"
                className="fill-slate-900 text-[10px] font-semibold pointer-events-none"
              >
                {t.vehicleName}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Nocturnal Curfew Coverage Status Badge */}
      {nightBanEnabledOverlay && nightBanInfo && (
        <div className="pointer-events-none absolute top-3 left-3 bg-white/92 backdrop-blur-sm border border-violet-200 rounded-lg px-2.5 py-1.5 text-[11px] text-violet-900 tabular-nums shadow-xs">
          夜间禁行 {formatMinutes(nightBanInfo.startMin)}–{formatMinutes(nightBanInfo.endMin)} ·{' '}
          {nightBanInfo.totalWaitMin > 0
            ? `避让 ${nightBanInfo.avoidedStops ?? banAffectedCusts.length} 站（等待 ${nightBanInfo.totalWaitMin}m）`
            : '当前时段畅行未触发'}
        </div>
      )}

      {/* Hover Inspector Overlay */}
      {hoveredCust && (
        <div className="pointer-events-none absolute top-3 right-3 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 shadow-sm max-w-[240px]">
          <div className="font-semibold text-slate-900 mb-1">
            {hoveredCust.id} · {hoveredCust.name}
          </div>
          <div className="space-y-0.5 text-[11px] text-slate-600 tabular-nums">
            <div>
              坐标: ({hoveredCust.x}, {hoveredCust.y}) · 需求: {hoveredCust.demand} {unitLabel}
            </div>
            <div>
              时间窗: {formatMinutes(hoveredCust.twStart)} – {formatMinutes(hoveredCust.twEnd)} · 卸货 {hoveredCust.serviceTime}m
            </div>
            {hoveredStop && (
              <div className="pt-1 mt-1 border-t border-slate-100 text-slate-800">
                分配: {hoveredStop.vehicleName} 第{hoveredStop.seq}站 · 预计 {formatMinutes(hoveredStop.arrivalMin)} ({hoveredStop.status})
                {hoveredStop.nightBanWaitMin > 0 && (
                  <div className="text-violet-700">禁行避让等待: {hoveredStop.nightBanWaitMin} 分钟</div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Map Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-3 bg-white/90 backdrop-blur-sm border border-slate-200 rounded-lg px-3 py-1.5 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded bg-slate-900" /> 配送中心
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-blue-600" /> 准时客户点
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full border-2 border-dashed border-amber-600 bg-white" /> 提前等待
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full border-2 border-dashed border-violet-600 bg-white" /> 禁行规避
        </span>
        {nightBanEnabledOverlay && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-2.5 rounded-xs border border-dashed border-violet-500 bg-violet-100/80" /> 禁行区覆盖
          </span>
        )}
        {showDemandHeatmap && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-orange-500/60 border border-orange-500" /> 需求热力气泡
          </span>
        )}
        {showIsochrones && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-2.5 rounded-full border border-dashed border-teal-600 bg-teal-50" />{' '}
            {metric === 'manhattan' ? 'L1等时菱形圈' : '等时服务圈'} (15/30/60m)
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-600" /> 超时延误
        </span>
      </div>
    </div>
  );
};
