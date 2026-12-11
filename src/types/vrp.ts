export type VrpModelType = 'CVRP' | 'VRPTW' | 'MDVRP';

export type SolverAlgorithm = 'CW_SAVINGS' | 'NEAREST_2OPT' | 'GENETIC' | 'ACO';

export type DistanceMetric = 'euclidean' | 'manhattan';

export type NodePriority = '标准' | '优先' | '加急';

export type CaseCategory =
  | '城市配送'
  | '冷链物流'
  | '电商配送'
  | '快递运输'
  | '医药配送'
  | '多仓配送';

export type ModuleId =
  | '01-model'
  | '02-cases'
  | '03-network'
  | '04-vrp'
  | '05-dispatch'
  | '06-timewindow'
  | '07-cost'
  | '08-simulation'
  | '09-python'
  | '10-ai'
  | '11-report';

export interface Depot {
  id: string;
  code: string;
  name: string;
  x: number; // 0 - 100 km plane
  y: number; // 0 - 100 km plane
}

export interface CustomerNode {
  id: string;
  name: string;
  x: number;
  y: number;
  demand: number; // kg or orders
  serviceTime: number; // minutes
  twStart: number; // minutes from 00:00, e.g. 510 = 08:30
  twEnd: number; // minutes from 00:00, e.g. 720 = 12:00
  priority: NodePriority;
  zone: string;
  isDynamic?: boolean;
}

export interface VehicleSpec {
  id: string;
  name: string;
  typeName: string;
  capacity: number;
  fixedCost: number; // RMB
  fuelCostPerKm: number; // RMB/km
  depotId: string;
  enabled: boolean;
}

export interface LabConfig {
  modelType: VrpModelType;
  algorithm: SolverAlgorithm;
  metric: DistanceMetric;
  tortuosity: number; // 1.0 - 1.5
  speedKmh: number; // 25 - 80
  startTimeMin: number; // e.g., 480 (08:00)
  timePenaltyPerMin: number; // RMB/min late
  nightBanEnabled: boolean; // 城市配送夜间禁行约束
  nightBanStartMin: number; // e.g., 1320 (22:00)
  nightBanEndMin: number; // e.g., 360 (06:00)
  gaPopSize: number;
  gaGenerations: number;
  acoAnts: number;
  acoEvaporation: number;
}

export interface RouteStopDetail {
  customerId: string;
  customerName: string;
  x: number;
  y: number;
  demand: number;
  cumulativeLoad: number;
  legDistanceKm: number;
  arrivalMin: number;
  waitMin: number;
  nightBanWaitMin: number;
  serviceStartMin: number;
  departureMin: number;
  delayMin: number;
  twStart: number;
  twEnd: number;
  priority: NodePriority;
  zone: string;
  status: '准时' | '等待' | '延误' | '禁行规避';
}

export interface VehicleRoute {
  vehicleId: string;
  vehicleName: string;
  typeName: string;
  depotId: string;
  depotName: string;
  color: string;
  capacity: number;
  totalLoad: number;
  loadRate: number; // 0 - 100+
  totalDistanceKm: number;
  totalTimeMin: number;
  waitMinutes: number;
  nightBanWaitMin: number;
  delayMinutes: number;
  fixedCost: number;
  fuelCost: number;
  penaltyCost: number;
  totalCost: number;
  carbonKg: number;
  stops: RouteStopDetail[];
}

export interface ConvergencePoint {
  iteration: number;
  bestDistance: number;
  avgDistance: number;
  bestCost: number;
}

export interface VrpKpis {
  activeVehicles: number;
  totalVehicles: number;
  totalDistanceKm: number;
  totalLoad: number;
  avgLoadRate: number;
  totalWaitMin: number;
  totalNightBanWaitMin: number;
  nightBanAvoidedStops: number;
  totalDelayMin: number;
  onTimeStops: number;
  delayedStops: number;
  totalStops: number;
  onTimeRate: number;
  fixedCost: number;
  fuelCost: number;
  penaltyCost: number;
  totalCost: number;
  totalCarbonKg: number;
}

export interface VrpSolution {
  id: string;
  label: string;
  modelType: VrpModelType;
  algorithm: SolverAlgorithm;
  routes: VehicleRoute[];
  unassignedIds: string[];
  kpis: VrpKpis;
  convergenceHistory: ConvergencePoint[];
  solveDurationMs: number;
  timestamp: string;
}

export interface CaseScenario {
  id: string;
  title: string;
  category: CaseCategory;
  modelType: VrpModelType;
  subtitle: string;
  summary: string;
  unitLabel: string;
  highlights: string[];
  depots: Depot[];
  customers: CustomerNode[];
  vehicles: VehicleSpec[];
  recommendedConfig: Partial<LabConfig>;
}
