import React, { useMemo, useState } from 'react';
import {
  CaseScenario,
  CustomerNode,
  Depot,
  LabConfig,
  ModuleId,
  VehicleSpec,
  VrpSolution,
} from './types/vrp';
import { CASE_LIBRARY } from './data/caseLibrary';
import { rebuildSolutionFromStopLists, solveVrp } from './utils/vrpSolver';
import {
  AlgebraicModelView,
  CaseLibraryView,
  NetworkManagerView,
} from './components/modules/FoundationModules';
import {
  TimeWindowView,
  VehicleDispatchView,
  VrpEngineView,
} from './components/modules/PlanningModules';
import {
  CostAnalysisView,
  PythonSolverView,
  SimulationSandboxView,
} from './components/modules/AnalyticsSimulationModules';
import {
  AiDiagnosisView,
  ReportExportView,
} from './components/modules/DecisionExportModules';
import {
  Sigma,
  Briefcase,
  Network,
  Route,
  Truck,
  Clock,
  BarChart3,
  Cpu,
  Terminal,
  Sparkles,
  FileSpreadsheet,
  Menu,
  X,
  RefreshCw,
} from 'lucide-react';

interface NavItem {
  id: ModuleId;
  num: string;
  label: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: '01-model', num: '01', label: '物流配送代数模型', group: '网络建模与案例', icon: Sigma },
  { id: '02-cases', num: '02', label: '六大实战案例库', group: '网络建模与案例', icon: Briefcase },
  { id: '03-network', num: '03', label: '配送网络与客户管理', group: '网络建模与案例', icon: Network },
  { id: '04-vrp', num: '04', label: 'VRP路径规划引擎', group: '路径规划与调度', icon: Route },
  { id: '05-dispatch', num: '05', label: '车辆调度与任务分配', group: '路径规划与调度', icon: Truck },
  { id: '06-timewindow', num: '06', label: '时间窗与动态配送', group: '路径规划与调度', icon: Clock },
  { id: '07-cost', num: '07', label: '运输成本与效率分析', group: '成本评价与仿真', icon: BarChart3 },
  { id: '08-simulation', num: '08', label: '智能算法与仿真沙盘', group: '成本评价与仿真', icon: Cpu },
  { id: '09-python', num: '09', label: 'Python路径求解引擎', group: '成本评价与仿真', icon: Terminal },
  { id: '10-ai', num: '10', label: 'AI配送诊断与知识导引', group: '智能决策与交付', icon: Sparkles },
  { id: '11-report', num: '11', label: '配送报告与方案导出', group: '智能决策与交付', icon: FileSpreadsheet },
];

const NAV_GROUPS = ['网络建模与案例', '路径规划与调度', '成本评价与仿真', '智能决策与交付'];

function createInitialConfig(scenario: CaseScenario): LabConfig {
  return {
    modelType: scenario.recommendedConfig.modelType ?? scenario.modelType,
    algorithm: scenario.recommendedConfig.algorithm ?? 'CW_SAVINGS',
    metric: scenario.recommendedConfig.metric ?? 'euclidean',
    tortuosity: scenario.recommendedConfig.tortuosity ?? 1.2,
    speedKmh: scenario.recommendedConfig.speedKmh ?? 40,
    startTimeMin: scenario.recommendedConfig.startTimeMin ?? 480,
    timePenaltyPerMin: scenario.recommendedConfig.timePenaltyPerMin ?? 10,
    nightBanEnabled: scenario.recommendedConfig.nightBanEnabled ?? true,
    nightBanStartMin: scenario.recommendedConfig.nightBanStartMin ?? 1320, // 22:00
    nightBanEndMin: scenario.recommendedConfig.nightBanEndMin ?? 360, // 06:00
    gaPopSize: 28,
    gaGenerations: 40,
    acoAnts: 16,
    acoEvaporation: 0.3,
  };
}

export default function App() {
  const initialCase = CASE_LIBRARY[0];
  const initialCfg = createInitialConfig(initialCase);

  const [activeModule, setActiveModule] = useState<ModuleId>('04-vrp');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [activeCase, setActiveCase] = useState<CaseScenario>(initialCase);
  const [depots, setDepots] = useState<Depot[]>(initialCase.depots);
  const [customers, setCustomers] = useState<CustomerNode[]>(initialCase.customers);
  const [vehicles, setVehicles] = useState<VehicleSpec[]>(initialCase.vehicles);
  const [config, setConfig] = useState<LabConfig>(initialCfg);

  const [solution, setSolution] = useState<VrpSolution>(() =>
    solveVrp(initialCase.depots, initialCase.customers, initialCase.vehicles, initialCfg, '初始基准方案')
  );
  const [savedSnapshots, setSavedSnapshots] = useState<VrpSolution[]>([]);

  const recompute = (
    nextDepots: Depot[],
    nextCustomers: CustomerNode[],
    nextVehicles: VehicleSpec[],
    nextConfig: LabConfig,
    label = '实时求解方案'
  ) => {
    const sol = solveVrp(nextDepots, nextCustomers, nextVehicles, nextConfig, label);
    setSolution(sol);
  };

  const handleSelectCase = (scenario: CaseScenario) => {
    const nextCfg = createInitialConfig(scenario);
    setActiveCase(scenario);
    setDepots(scenario.depots);
    setCustomers(scenario.customers);
    setVehicles(scenario.vehicles);
    setConfig(nextCfg);
    setSavedSnapshots([]);
    recompute(scenario.depots, scenario.customers, scenario.vehicles, nextCfg, `${scenario.category}基准`);
    setActiveModule('04-vrp');
  };

  const handleUpdateConfig = (patch: Partial<LabConfig>) => {
    const nextCfg = { ...config, ...patch };
    setConfig(nextCfg);
    recompute(depots, customers, vehicles, nextCfg);
  };

  const handleUpdateCustomers = (nextCustomers: CustomerNode[]) => {
    setCustomers(nextCustomers);
    recompute(depots, nextCustomers, vehicles, config);
  };

  const handleUpdateDepots = (nextDepots: Depot[]) => {
    setDepots(nextDepots);
    recompute(nextDepots, customers, vehicles, config);
  };

  const handleUpdateVehicles = (nextVehicles: VehicleSpec[]) => {
    setVehicles(nextVehicles);
    recompute(depots, customers, nextVehicles, config);
  };

  const handleMoveStopBetweenVehicles = (
    customerId: string,
    fromVehicleId: string,
    toVehicleId: string
  ) => {
    const stopLists = solution.routes.map((r) => {
      const ids = r.stops.map((s) => s.customerId);
      if (r.vehicleId === fromVehicleId) {
        return { vehicleId: r.vehicleId, stopIds: ids.filter((id) => id !== customerId) };
      }
      if (r.vehicleId === toVehicleId) {
        return { vehicleId: r.vehicleId, stopIds: [...ids, customerId] };
      }
      return { vehicleId: r.vehicleId, stopIds: ids };
    });
    const rebuilt = rebuildSolutionFromStopLists(stopLists, depots, customers, vehicles, config);
    setSolution(rebuilt);
  };

  const handleInjectDynamicCustomer = (newCust: CustomerNode) => {
    const nextCustomers = [...customers, newCust];
    setCustomers(nextCustomers);
    recompute(depots, nextCustomers, vehicles, config, '动态插单重调度');
  };

  const handleSaveSnapshot = () => {
    setSavedSnapshots((prev) => [
      { ...solution, label: `方案快照 #${prev.length + 1}` },
      ...prev.slice(0, 5),
    ]);
  };

  const activeNav = useMemo(
    () => NAV_ITEMS.find((item) => item.id === activeModule) ?? NAV_ITEMS[3],
    [activeModule]
  );

  const renderSidebarContent = () => (
    <div className="h-full flex flex-col bg-white border-r border-slate-200">
      {/* Brand Area */}
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
        <div>
          <div className="text-sm font-bold tracking-tight text-slate-900">
            供应链物流配送实验室
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            VRP 路径规划 · 车辆调度优化
          </div>
        </div>
        <button
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-800"
          aria-label="关闭导航"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Grouped 11 Modules Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((groupName) => {
          const items = NAV_ITEMS.filter((i) => i.group === groupName);
          return (
            <div key={groupName}>
              <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-400">
                {groupName}
              </div>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = item.id === activeModule;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveModule(item.id);
                        setSidebarOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs transition-colors text-left ${
                        isActive
                          ? 'bg-blue-50 text-blue-700 font-semibold'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-blue-600' : 'text-slate-400'
                        }`}
                      />
                      <span className="font-mono text-[11px] opacity-70 tabular-nums shrink-0">
                        {item.num}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Active Case Footer Card */}
      <div className="p-4 border-t border-slate-100 bg-slate-50/70">
        <div className="text-[11px] text-slate-500">当前实验案例</div>
        <div className="text-xs font-semibold text-slate-900 mt-0.5 truncate">
          {activeCase.title}
        </div>
        <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
          {activeCase.category} · {config.modelType} · {customers.length} 客户点
        </div>
        <button
          onClick={() => setActiveModule('02-cases')}
          className="mt-2.5 w-full py-1.5 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors"
        >
          切换实战案例
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F9FC] text-slate-900">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden lg:block w-[256px] shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative w-[264px] max-w-[85vw] h-full z-10">
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="打开菜单"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">实验模块</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {activeNav.num}. {activeNav.label}
              </span>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 tabular-nums whitespace-nowrap">
            <span>{activeCase.category}</span>
            <span aria-hidden="true">·</span>
            <span>{config.modelType}</span>
            <span aria-hidden="true">·</span>
            <span>总里程 {solution.kpis.totalDistanceKm} km</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-slate-800">总成本 ¥{solution.kpis.totalCost.toFixed(0)}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => recompute(depots, customers, vehicles, config, '快速重算')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" /> 重新求解
            </button>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1360px] w-full mx-auto">
          {activeModule === '01-model' && (
            <AlgebraicModelView
              depots={depots}
              customers={customers}
              config={config}
              solution={solution}
              unitLabel={activeCase.unitLabel}
              onUpdateConfig={handleUpdateConfig}
            />
          )}

          {activeModule === '02-cases' && (
            <CaseLibraryView
              activeCaseId={activeCase.id}
              onSelectCase={handleSelectCase}
            />
          )}

          {activeModule === '03-network' && (
            <NetworkManagerView
              depots={depots}
              customers={customers}
              config={config}
              unitLabel={activeCase.unitLabel}
              onUpdateCustomers={handleUpdateCustomers}
              onUpdateDepots={handleUpdateDepots}
            />
          )}

          {activeModule === '04-vrp' && (
            <VrpEngineView
              depots={depots}
              customers={customers}
              vehicles={vehicles}
              config={config}
              solution={solution}
              savedSnapshots={savedSnapshots}
              unitLabel={activeCase.unitLabel}
              onUpdateConfig={handleUpdateConfig}
              onSolveNow={() => recompute(depots, customers, vehicles, config)}
              onSaveSnapshot={handleSaveSnapshot}
            />
          )}

          {activeModule === '05-dispatch' && (
            <VehicleDispatchView
              vehicles={vehicles}
              depots={depots}
              config={config}
              solution={solution}
              unitLabel={activeCase.unitLabel}
              onUpdateVehicles={handleUpdateVehicles}
              onMoveStopBetweenVehicles={handleMoveStopBetweenVehicles}
            />
          )}

          {activeModule === '06-timewindow' && (
            <TimeWindowView
              config={config}
              solution={solution}
              unitLabel={activeCase.unitLabel}
              onUpdateConfig={handleUpdateConfig}
            />
          )}

          {activeModule === '07-cost' && (
            <CostAnalysisView
              depots={depots}
              customers={customers}
              vehicles={vehicles}
              config={config}
              solution={solution}
              unitLabel={activeCase.unitLabel}
            />
          )}

          {activeModule === '08-simulation' && (
            <SimulationSandboxView
              depots={depots}
              customers={customers}
              vehicles={vehicles}
              config={config}
              solution={solution}
              unitLabel={activeCase.unitLabel}
              onUpdateConfig={handleUpdateConfig}
              onApplySolution={setSolution}
              onInjectDynamicCustomer={handleInjectDynamicCustomer}
            />
          )}

          {activeModule === '09-python' && (
            <PythonSolverView
              depots={depots}
              customers={customers}
              vehicles={vehicles}
              config={config}
              solution={solution}
            />
          )}

          {activeModule === '10-ai' && (
            <AiDiagnosisView
              activeCase={activeCase}
              config={config}
              solution={solution}
            />
          )}

          {activeModule === '11-report' && (
            <ReportExportView
              activeCase={activeCase}
              depots={depots}
              customers={customers}
              vehicles={vehicles}
              config={config}
              solution={solution}
            />
          )}
        </main>
      </div>
    </div>
  );
}
