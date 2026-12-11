import React, { useEffect, useMemo, useState } from 'react';
import {
  CaseScenario,
  CustomerNode,
  Depot,
  LabConfig,
  VehicleSpec,
  VrpSolution,
} from '../../types/vrp';
import { CASE_LIBRARY } from '../../data/caseLibrary';
import { ALGORITHM_LABELS, formatMinutes, solveVrp } from '../../utils/vrpSolver';
import { VrpNetworkMap } from '../visuals/VrpNetworkMap';
import { CostStructureChart } from '../visuals/Charts';
import {
  Sparkles,
  Send,
  Download,
  Printer,
  AlertTriangle,
  Lightbulb,
  BookOpen,
  Eye,
  EyeOff,
  Database,
  X,
  Settings,
  KeyRound,
  CheckCircle2,
} from 'lucide-react';

/* ============================================================================
 * Module 10: AI配送诊断与知识导引 (AiDiagnosisView)
 * ============================================================================ */
type LlmModelId = 'gemini-3-flash' | 'deepseek-v4-pro';

interface LlmConfig {
  model: LlmModelId;
  apiKey: string;
  confirmed: boolean;
}

const LLM_MODEL_META: Record<
  LlmModelId,
  { label: string; apiModelId: string; provider: string; hint: string }
> = {
  'gemini-3-flash': {
    label: 'Gemini 3 Flash',
    apiModelId: 'gemini-3-flash-preview',
    provider: 'Google Gemini API',
    hint: '适合高速路径诊断、结构化 JSON 报告与运筹问答（直连 generativelanguage.googleapis.com）',
  },
  'deepseek-v4-pro': {
    label: 'DeepSeek-V4-Pro',
    apiModelId: 'deepseek-v4-pro',
    provider: 'DeepSeek API',
    hint: '适合深度组合优化推理与复杂约束调度建议（直连 api.deepseek.com）',
  },
};

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

async function callBrowserLlm(params: {
  model: LlmModelId;
  apiKey: string;
  systemInstruction: string;
  prompt: string;
  expectJson?: boolean;
}): Promise<string> {
  const { model, apiKey, systemInstruction, prompt, expectJson } = params;
  const key = apiKey.trim();
  if (!key) {
    throw new Error('请先输入有效的 API-Key 后再调用大模型。');
  }

  if (model === 'gemini-3-flash') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${LLM_MODEL_META[model].apiModelId}:generateContent`;
    const body: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    };
    if (expectJson) {
      body.generationConfig = {
        responseMimeType: 'application/json',
      };
    }

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key,
      },
      body: JSON.stringify(body),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg =
        (data as { error?: { message?: string } })?.error?.message ||
        `Gemini API 请求失败 (${resp.status})`;
      throw new Error(msg);
    }
    const text = (
      data as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      }
    )?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('');
    if (!text) {
      throw new Error('Gemini 未返回有效内容，请检查 API-Key 或模型配额。');
    }
    return text;
  }

  // DeepSeek-V4-Pro (OpenAI-compatible Chat Completions endpoint)
  const resp = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: LLM_MODEL_META['deepseek-v4-pro'].apiModelId,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: prompt },
      ],
      ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
    }),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const msg =
      (data as { error?: { message?: string } })?.error?.message ||
      `DeepSeek API 请求失败 (${resp.status})`;
    throw new Error(msg);
  }
  const text = (
    data as { choices?: Array<{ message?: { content?: string } }> }
  )?.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error('DeepSeek-V4-Pro 未返回有效内容，请检查 API-Key 与账户余额。');
  }
  return text;
}
interface AiDiagReport {
  executiveSummary?: string;
  anomalies?: Array<{ title: string; severity: string; detail: string }>;
  utilizationAnalysis?: string;
  recommendations?: Array<{ action: string; expectedImpact: string }>;
  orKnowledgeTip?: string;
}

export const AiDiagnosisView: React.FC<{
  activeCase: CaseScenario;
  config: LabConfig;
  solution: VrpSolution;
}> = ({ activeCase, config, solution }) => {
  // Confirmed LLM config stored in sessionStorage for browser-side GitHub Pages usage
  const [llmConfig, setLlmConfig] = useState<LlmConfig>(() => {
    try {
      const saved = sessionStorage.getItem('vrp_lab_llm_cfg');
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<LlmConfig>;
        if (
          (parsed.model === 'gemini-3-flash' || parsed.model === 'deepseek-v4-pro') &&
          typeof parsed.apiKey === 'string' &&
          parsed.apiKey.trim().length > 0 &&
          parsed.confirmed
        ) {
          return { model: parsed.model, apiKey: parsed.apiKey, confirmed: true };
        }
      }
    } catch {
      // ignore storage errors
    }
    return { model: 'gemini-3-flash', apiKey: '', confirmed: false };
  });

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftModel, setDraftModel] = useState<LlmModelId>(llmConfig.model);
  const [draftKey, setDraftKey] = useState<string>(llmConfig.apiKey);
  const [showKey, setShowKey] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const [diagLoading, setDiagLoading] = useState(false);
  const [diagReport, setDiagReport] = useState<AiDiagReport | null>(null);
  const [diagError, setDiagError] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<
    Array<{ role: 'user' | 'assistant'; text: string; modelLabel?: string }>
  >([]);
  const [chatError, setChatError] = useState<string | null>(null);

  // Deterministic pre-diagnosis insights derived directly from solver outputs
  const lowLoadRoutes = solution.routes.filter((r) => r.stops.length > 0 && r.loadRate < 50);
  const delayedRoutes = solution.routes.filter((r) => r.delayMinutes > 0);
  const waitRoutes = solution.routes.filter((r) => r.waitMinutes > 20);

  const hasValidKey = llmConfig.confirmed && llmConfig.apiKey.trim().length > 0;

  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen]);

  const openSettingsDialog = () => {
    setDraftModel(llmConfig.model);
    setDraftKey(llmConfig.apiKey);
    setSettingsError(null);
    setSettingsOpen(true);
  };

  const handleConfirmLlmSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedKey = draftKey.trim();
    if (!cleanedKey) {
      setSettingsError('请先手工输入有效的 API-Key，再点击确认大模型。');
      return;
    }
    const nextCfg: LlmConfig = {
      model: draftModel,
      apiKey: cleanedKey,
      confirmed: true,
    };
    setLlmConfig(nextCfg);
    try {
      sessionStorage.setItem('vrp_lab_llm_cfg', JSON.stringify(nextCfg));
    } catch {
      // ignore
    }
    setSettingsError(null);
    setDiagError(null);
    setChatError(null);
    setSettingsOpen(false);
  };

  const handleClearApiKey = () => {
    const resetCfg: LlmConfig = { model: draftModel, apiKey: '', confirmed: false };
    setDraftKey('');
    setLlmConfig(resetCfg);
    try {
      sessionStorage.removeItem('vrp_lab_llm_cfg');
    } catch {
      // ignore
    }
  };

  const buildContextSummary = () => ({
    caseTitle: activeCase.title,
    category: activeCase.category,
    modelType: config.modelType,
    algorithm: ALGORITHM_LABELS[config.algorithm],
    speedKmh: config.speedKmh,
    tortuosity: config.tortuosity,
    nightBanEnabled: config.nightBanEnabled,
    nightBanWindow: config.nightBanEnabled
      ? `${formatMinutes(config.nightBanStartMin)}-${formatMinutes(config.nightBanEndMin)}`
      : '未启用',
    kpis: solution.kpis,
    routes: solution.routes.map((r) => ({
      vehicle: r.vehicleName,
      stopsCount: r.stops.length,
      loadRatePercent: r.loadRate,
      distanceKm: r.totalDistanceKm,
      waitMinutes: r.waitMinutes,
      nightBanWaitMin: r.nightBanWaitMin,
      delayMinutes: r.delayMinutes,
      totalCost: r.totalCost,
    })),
  });

  const handleRunDiagnosis = async () => {
    if (!hasValidKey) {
      setDiagError('所有大模型调用必须先输入 API-Key 并确认大模型。请先在右上角齿轮设置中配置。');
      openSettingsDialog();
      return;
    }
    setDiagLoading(true);
    setDiagError(null);
    try {
      const systemInstruction =
        '你是资深的供应链运筹学与城市物流调度专家。请输出严格合法的 JSON 对象（简体中文），必须包含以下字段：' +
        'executiveSummary（2-3句整体评估摘要），anomalies（数组，元素含 title, severity["高"|"中"|"低"], detail），' +
        'utilizationAnalysis（车队载重均衡分析字符串），recommendations（数组，元素含 action, expectedImpact），' +
        'orKnowledgeTip（结合本案例的VRP运筹学理论导引字符串）。';
      const prompt = `请基于以下 VRP 物流配送实验方案数据，进行深度诊断并输出 JSON 报告：\n\n${JSON.stringify(
        buildContextSummary(),
        null,
        2
      )}`;

      const rawText = await callBrowserLlm({
        model: llmConfig.model,
        apiKey: llmConfig.apiKey,
        systemInstruction,
        prompt,
        expectJson: true,
      });
      const parsed = JSON.parse(stripJsonFence(rawText)) as AiDiagReport;
      setDiagReport(parsed);
    } catch (err: unknown) {
      setDiagError(err instanceof Error ? err.message : 'AI 诊断调用失败');
    } finally {
      setDiagLoading(false);
    }
  };

  const handleSendQuestion = async (qText?: string) => {
    const q = (qText ?? question).trim();
    if (!q) return;
    if (!hasValidKey) {
      setChatError('所有大模型调用必须先输入 API-Key 并确认大模型。请先在右上角齿轮设置中配置。');
      openSettingsDialog();
      return;
    }

    setChatMessages((prev) => [...prev, { role: 'user', text: q }]);
    if (!qText) setQuestion('');
    setChatLoading(true);
    setChatError(null);
    try {
      const systemInstruction =
        '你是供应链物流配送 WebApp 实验室的运筹学与算法导引助教。请用简体中文清晰、分点、结合当前实验参数解答用户的 VRP 建模、时间窗、夜间禁行避让、启发式算法（C-W 节约法、遗传算法、蚁群算法、2-Opt）或车辆调度问题。';
      const prompt = `当前实验环境参数摘要：\n${JSON.stringify(
        buildContextSummary()
      )}\n\n用户问题：${q}`;

      const answer = await callBrowserLlm({
        model: llmConfig.model,
        apiKey: llmConfig.apiKey,
        systemInstruction,
        prompt,
        expectJson: false,
      });

      setChatMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: answer,
          modelLabel: LLM_MODEL_META[llmConfig.model].label,
        },
      ]);
    } catch (err: unknown) {
      setChatError(err instanceof Error ? err.message : '大模型问答调用失败');
    } finally {
      setChatLoading(false);
    }
  };

  const quickTopics = [
    '如何降低当前方案中的时间窗延误？',
    '节约里程法与遗传算法在本案例中有何差异？',
    '夜间禁行时段规避如何影响门店准点率与发车时刻？',
  ];

  return (
    <div className="space-y-6">
      {/* Deterministic Quick Health Scan + Gear Settings Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">10. AI 配送诊断与运筹知识导引</h2>
            <p className="text-xs text-slate-500 mt-1">
              纯浏览器端直连大模型调用（适配 GitHub 静态部署），须先点击右侧齿轮配置 API-Key 并确认模型后方可调用。
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleRunDiagnosis}
              disabled={diagLoading}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {diagLoading ? '正在深度诊断...' : '生成 AI 智能调度诊断报告'}
            </button>
            <button
              onClick={openSettingsDialog}
              title="设置大模型与 API-Key"
              aria-label="设置大模型与 API-Key"
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 border rounded-lg text-xs transition-colors whitespace-nowrap shrink-0 ${
                hasValidKey
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/70'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className="hidden sm:inline font-medium">
                {hasValidKey ? LLM_MODEL_META[llmConfig.model].label : '配置 API-Key'}
              </span>
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 text-xs">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-slate-500 mb-1">车辆满载均衡检测</div>
            <div className="font-semibold text-slate-900">
              {lowLoadRoutes.length > 0
                ? `发现 ${lowLoadRoutes.length} 辆车满载率低于 50%`
                : '各车次满载率分布健康均衡'}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              车队平均装载率 {solution.kpis.avgLoadRate}%
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-slate-500 mb-1">时间窗违约风险检测</div>
            <div className="font-semibold text-slate-900">
              {delayedRoutes.length > 0
                ? `${delayedRoutes.length} 条路径存在超时延误（累计 ${solution.kpis.totalDelayMin}m）`
                : '全网站点均在时间窗截止前送达'}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              当前准点率 {solution.kpis.onTimeRate}%
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-slate-500 mb-1">等待缓冲冗余检测</div>
            <div className="font-semibold text-slate-900">
              {waitRoutes.length > 0
                ? `${waitRoutes.length} 辆车提前到店等待超 20 分钟`
                : '发车与在途时序衔接紧凑'}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              总等待时间 {solution.kpis.totalWaitMin} 分钟
            </div>
          </div>
        </div>
      </div>

      {/* AI Structured Report + 大模型回答问题对话框 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">AI 调度诊断结论与优化建议</h3>
            <span className="text-[11px] text-slate-500">
              {hasValidKey
                ? `模型就绪：${LLM_MODEL_META[llmConfig.model].label}`
                : '未设置 API-Key（需点击右上角齿轮配置）'}
            </span>
          </div>

          {diagError && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {diagError}
            </div>
          )}

          {diagReport ? (
            <div className="space-y-4 text-xs leading-relaxed">
              {diagReport.executiveSummary && (
                <div className="p-4 rounded-lg bg-blue-50/60 border border-blue-200/80 text-slate-800">
                  <div className="font-semibold text-blue-950 mb-1">综合评估摘要</div>
                  <p>{diagReport.executiveSummary}</p>
                </div>
              )}

              {diagReport.anomalies && diagReport.anomalies.length > 0 && (
                <div className="space-y-2">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> 异常与瓶颈识别
                  </div>
                  {diagReport.anomalies.map((a, idx) => (
                    <div key={idx} className="p-3 rounded-lg border border-slate-200">
                      <div className="flex items-center justify-between font-medium text-slate-900">
                        <span>{a.title}</span>
                        <span className="text-amber-700">风险等级：{a.severity}</span>
                      </div>
                      <p className="text-slate-600 mt-1">{a.detail}</p>
                    </div>
                  ))}
                </div>
              )}

              {diagReport.utilizationAnalysis && (
                <div className="p-3.5 rounded-lg border border-slate-200">
                  <div className="font-semibold text-slate-900 mb-1">运力与载重结构分析</div>
                  <p className="text-slate-600">{diagReport.utilizationAnalysis}</p>
                </div>
              )}

              {diagReport.recommendations && diagReport.recommendations.length > 0 && (
                <div className="space-y-2">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Lightbulb className="w-3.5 h-3.5 text-emerald-600" /> 可执行调度优化建议
                  </div>
                  {diagReport.recommendations.map((rec, idx) => (
                    <div key={idx} className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
                      <div className="font-medium text-slate-900">{rec.action}</div>
                      <div className="text-emerald-700 mt-1">预期成效：{rec.expectedImpact}</div>
                    </div>
                  ))}
                </div>
              )}

              {diagReport.orKnowledgeTip && (
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5 mb-1">
                    <BookOpen className="w-3.5 h-3.5 text-blue-600" /> 运筹学理论导引
                  </div>
                  <p>{diagReport.orKnowledgeTip}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="py-16 text-center text-xs text-slate-400 space-y-2">
              <div>
                点击右上角小齿轮图标输入 API-Key 并确认大模型后，点击“生成 AI 智能调度诊断报告”即可由浏览器直接调用所选模型生成深度分析。
              </div>
            </div>
          )}
        </div>

        {/* 大模型回答问题对话框 */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between min-h-[440px]">
          <div className="space-y-3.5 flex-1 flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">大模型回答问题对话框</h3>
              <button
                onClick={openSettingsDialog}
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-blue-700"
              >
                <Settings className="w-3 h-3" />
                {hasValidKey ? LLM_MODEL_META[llmConfig.model].label : '设置 API-Key'}
              </button>
            </div>

            {!hasValidKey && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center justify-between gap-2">
                <span>调用大模型前须先输入 API-Key 并确认模型</span>
                <button
                  onClick={openSettingsDialog}
                  className="px-2 py-1 bg-white border border-amber-300 rounded text-amber-900 font-medium hover:bg-amber-100/50 whitespace-nowrap shrink-0"
                >
                  立即设置
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {quickTopics.map((qt) => (
                <button
                  key={qt}
                  onClick={() => handleSendQuestion(qt)}
                  className="px-2.5 py-1.5 text-[11px] text-left border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors"
                >
                  {qt}
                </button>
              ))}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto max-h-[290px] pr-1 py-2">
              {chatMessages.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  输入关于 VRP 建模、时间窗延误、夜间禁行避让或启发式算法的任何问题，所选大模型将结合当前路网数据直接解答。
                </div>
              ) : (
                chatMessages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-lg text-xs leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-blue-600 text-white ml-8'
                        : 'bg-slate-50 border border-slate-200 text-slate-800 mr-4'
                    }`}
                  >
                    {m.role === 'assistant' && m.modelLabel && (
                      <div className="text-[10px] font-medium text-slate-500 mb-1">
                        {m.modelLabel}
                      </div>
                    )}
                    {m.text}
                  </div>
                ))
              )}
              {chatLoading && <div className="text-xs text-slate-400">正在等待大模型响应...</div>}
              {chatError && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {chatError}
                </div>
              )}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendQuestion();
            }}
            className="pt-3 border-t border-slate-100 flex items-center gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                hasValidKey
                  ? `向 ${LLM_MODEL_META[llmConfig.model].label} 提问...`
                  : '请先点击右上角齿轮设置 API-Key 后提问...'
              }
              className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={chatLoading || !question.trim()}
              className="inline-flex items-center gap-1 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-medium rounded-lg shrink-0"
            >
              <Send className="w-3.5 h-3.5" /> 提问
            </button>
          </form>
        </div>
      </div>

      {/* Gear Settings Modal: 1. 手工输入 API-Key  2. 选择两个大模型  3. 确认大模型 */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmLlmSettings}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Settings className="w-4 h-4 text-slate-600" />
                <span>大模型与 API-Key 设置</span>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-800 rounded"
                aria-label="关闭设置"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-xs">
              {/* Step 1: 手工输入 API-Key */}
              <div className="space-y-2">
                <label className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                  1. 手工输入 API-Key
                </label>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={draftKey}
                    onChange={(e) => {
                      setDraftKey(e.target.value);
                      if (settingsError) setSettingsError(null);
                    }}
                    placeholder={
                      draftModel === 'gemini-3-flash'
                        ? '输入 Google Gemini API-Key (AIza...)'
                        : '输入 DeepSeek API-Key (sk-...)'
                    }
                    autoComplete="off"
                    className="w-full pl-3 pr-9 py-2 border border-slate-200 rounded-lg font-mono text-xs focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label={showKey ? '隐藏密钥' : '显示密钥'}
                  >
                    {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  适配 GitHub 静态部署与浏览器直连调用：密钥仅暂存于当前浏览器会话（sessionStorage），不会写入代码仓库；请勿在公共设备上泄露个人密钥。
                </p>
              </div>

              {/* Step 2: 选择两个大模型 */}
              <div className="space-y-2">
                <div className="font-semibold text-slate-900">2. 选择大模型</div>
                <div className="space-y-2">
                  {(['gemini-3-flash', 'deepseek-v4-pro'] as const).map((mId) => {
                    const meta = LLM_MODEL_META[mId];
                    const selected = draftModel === mId;
                    return (
                      <label
                        key={mId}
                        className={`block p-3 rounded-lg border cursor-pointer transition-colors ${
                          selected
                            ? 'border-blue-600 bg-blue-50/40'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <input
                              type="radio"
                              name="llmModel"
                              checked={selected}
                              onChange={() => setDraftModel(mId)}
                              className="accent-blue-600"
                            />
                            <span className="font-semibold text-slate-900">{meta.label}</span>
                          </div>
                          <span className="font-mono text-[11px] text-slate-500">{meta.apiModelId}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1 pl-5">{meta.hint}</div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {settingsError && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px]">
                  {settingsError}
                </div>
              )}
            </div>

            {/* Step 3: 确认大模型 */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
              {llmConfig.confirmed ? (
                <button
                  type="button"
                  onClick={handleClearApiKey}
                  className="text-xs text-slate-500 hover:text-red-600"
                >
                  清除已保存密钥
                </button>
              ) : (
                <span className="text-[11px] text-slate-400">输入 API-Key 后方可启用</span>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="px-3 py-1.5 text-xs border border-slate-200 bg-white rounded-lg text-slate-700 hover:bg-slate-100"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> 3. 确认大模型
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * Module 11: 配送报告与方案导出 (ReportExportView)
 * ============================================================================ */
function buildCaseLabConfig(scenario: CaseScenario, baseConfig: LabConfig): LabConfig {
  return {
    ...baseConfig,
    modelType: scenario.recommendedConfig.modelType ?? scenario.modelType,
    algorithm: scenario.recommendedConfig.algorithm ?? baseConfig.algorithm,
    metric: scenario.recommendedConfig.metric ?? 'euclidean',
    tortuosity: scenario.recommendedConfig.tortuosity ?? 1.2,
    speedKmh: scenario.recommendedConfig.speedKmh ?? 40,
    startTimeMin: scenario.recommendedConfig.startTimeMin ?? 480,
    timePenaltyPerMin: scenario.recommendedConfig.timePenaltyPerMin ?? 10,
    nightBanEnabled: scenario.recommendedConfig.nightBanEnabled ?? baseConfig.nightBanEnabled,
    nightBanStartMin: scenario.recommendedConfig.nightBanStartMin ?? baseConfig.nightBanStartMin,
    nightBanEndMin: scenario.recommendedConfig.nightBanEndMin ?? baseConfig.nightBanEndMin,
  };
}

export const ReportExportView: React.FC<{
  activeCase: CaseScenario;
  depots: Depot[];
  customers: CustomerNode[];
  vehicles: VehicleSpec[];
  config: LabConfig;
  solution: VrpSolution;
}> = ({ activeCase, depots, customers, vehicles, config, solution }) => {
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [selectedCaseId, setSelectedCaseId] = useState<string>(activeCase.id);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);

  useEffect(() => {
    setSelectedCaseId(activeCase.id);
  }, [activeCase.id]);

  useEffect(() => {
    if (!previewModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewModalOpen]);

  // Resolve active slice: if matching workspace activeCase, use live modified state; otherwise solve benchmark for selected case slice
  const sliceData = useMemo(() => {
    const targetCase = CASE_LIBRARY.find((c) => c.id === selectedCaseId) ?? activeCase;
    const isLiveActive = targetCase.id === activeCase.id;
    if (isLiveActive) {
      return {
        scenario: activeCase,
        depots,
        customers,
        vehicles,
        config,
        solution,
        isLive: true,
      };
    }
    const sliceCfg = buildCaseLabConfig(targetCase, config);
    const sliceSol = solveVrp(
      targetCase.depots,
      targetCase.customers,
      targetCase.vehicles,
      sliceCfg,
      `${targetCase.category}基准方案`
    );
    return {
      scenario: targetCase,
      depots: targetCase.depots,
      customers: targetCase.customers,
      vehicles: targetCase.vehicles,
      config: sliceCfg,
      solution: sliceSol,
      isLive: false,
    };
  }, [selectedCaseId, activeCase, depots, customers, vehicles, config, solution]);

  const {
    scenario: rScenario,
    depots: rDepots,
    customers: rCustomers,
    vehicles: rVehicles,
    config: rConfig,
    solution: rSolution,
    isLive,
  } = sliceData;

  const totalDemand = rCustomers.reduce((s, c) => s + c.demand, 0);
  const totalFleetCap = rVehicles.filter((v) => v.enabled).reduce((s, v) => s + v.capacity, 0);

  const recommendations = useMemo(() => {
    const items: string[] = [];
    const lowLoad = rSolution.routes.filter((r) => r.stops.length > 0 && r.loadRate < 55);
    const delayed = rSolution.routes.filter((r) => r.delayMinutes > 0);
    const nightBanHits = rSolution.routes.reduce(
      (sum, r) => sum + r.stops.filter((s) => s.status === '禁行规避').length,
      0
    );

    if (lowLoad.length > 0) {
      items.push(
        `运力整合建议：检测到 ${lowLoad.length} 个车次满载率低于 55%（最低 ${Math.min(
          ...lowLoad.map((r) => r.loadRate)
        ).toFixed(1)}%），建议在 05 模块合并临近订单或停用冗余小车型，以降低固定出车成本。`
      );
    }
    if (delayed.length > 0) {
      items.push(
        `时间窗履约优化：共有 ${delayed.length} 条路径出现延误（累计延误 ${rSolution.kpis.totalDelayMin} 分钟），建议提前发车时刻或使用遗传算法（GA）/2-Opt 对早窗高优先门店进行前置排序。`
      );
    }
    if (rConfig.nightBanEnabled && nightBanHits > 0) {
      items.push(
        `夜间禁行自动规避：在 ${formatMinutes(rConfig.nightBanStartMin)}–${formatMinutes(
          rConfig.nightBanEndMin
        )} 禁行时段内，引擎已对 ${nightBanHits} 个站点执行停驻等待与解禁后通行调度（累计规避时长 ${rSolution.kpis.totalNightBanWaitMin} 分钟）。`
      );
    }
    if (items.length === 0) {
      items.push(
        `当前方案结构均衡：车队平均满载率 ${rSolution.kpis.avgLoadRate}%、时间窗准点率 ${rSolution.kpis.onTimeRate}%，未出现明显超载或延误瓶颈，可直接作为执行调度方案下发。`
      );
    }
    return items;
  }, [rSolution, rConfig]);

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    setExportStatus(`已成功导出 ${filename}`);
    setTimeout(() => setExportStatus(null), 2600);
  };

  // Raw dataset download per case slice (CSV / JSON)
  const csvCell = (val: string | number) => {
    const s = String(val);
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const handleDownloadCaseRawCsv = (target: CaseScenario) => {
    const srcDepots = target.id === activeCase.id ? depots : target.depots;
    const srcCustomers = target.id === activeCase.id ? customers : target.customers;
    const srcVehicles = target.id === activeCase.id ? vehicles : target.vehicles;

    const header =
      '记录类型,编号,名称,区域/车型,X坐标,Y坐标,需求/核载,服务时长(分),时间窗起,时间窗止,优先级/固定成本,所属仓/油耗\n';
    const depotRows = srcDepots.map((d) =>
      ['配送中心', d.id, d.name, d.code, d.x, d.y, 0, 0, '00:00', '24:00', '仓库节点', '-'].map(csvCell).join(',')
    );
    const custRows = srcCustomers.map((c) =>
      [
        '客户节点',
        c.id,
        c.name,
        c.zone,
        c.x,
        c.y,
        c.demand,
        c.serviceTime,
        formatMinutes(c.twStart),
        formatMinutes(c.twEnd),
        c.priority,
        '-',
      ]
        .map(csvCell)
        .join(',')
    );
    const vehRows = srcVehicles.map((v) =>
      [
        '运输车辆',
        v.id,
        v.name,
        v.typeName,
        '-',
        '-',
        v.capacity,
        '-',
        '-',
        '-',
        v.fixedCost,
        `${v.depotId}(${v.fuelCostPerKm}元/km)`,
      ]
        .map(csvCell)
        .join(',')
    );
    const csv = '\uFEFF' + header + [...depotRows, ...custRows, ...vehRows].join('\n');
    downloadFile(`原始数据_${target.category}_${target.id}.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleDownloadCaseRawJson = (target: CaseScenario) => {
    const isLiveTarget = target.id === activeCase.id;
    const payload = {
      exportedAt: new Date().toISOString(),
      source: isLiveTarget ? 'live-workspace' : 'case-library-raw',
      id: target.id,
      category: target.category,
      title: target.title,
      modelType: target.modelType,
      unitLabel: target.unitLabel,
      summary: target.summary,
      depots: isLiveTarget ? depots : target.depots,
      customers: isLiveTarget ? customers : target.customers,
      vehicles: isLiveTarget ? vehicles : target.vehicles,
      recommendedConfig: target.recommendedConfig,
    };
    downloadFile(
      `原始算例_${target.category}_${target.id}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
  };

  const handleExportCsv = () => {
    const header = '车次,车型,配送中心,站序,客户编号,客户名称,需求量,累计载重,到达时刻,离开时刻,等待(分),延误(分),状态\n';
    const rows = rSolution.routes
      .flatMap((r) =>
        r.stops.map(
          (s, idx) =>
            `${r.vehicleName},${r.typeName},${r.depotName},${idx + 1},${s.customerId},${s.customerName},${s.demand},${s.cumulativeLoad},${formatMinutes(s.arrivalMin)},${formatMinutes(s.departureMin)},${s.waitMin},${s.delayMin},${s.status}`
        )
      )
      .join('\n');
    downloadFile(`配送调度任务表_${rScenario.category}.csv`, '\uFEFF' + header + rows, 'text/csv;charset=utf-8');
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      case: { id: rScenario.id, title: rScenario.title, category: rScenario.category },
      config: rConfig,
      depots: rDepots,
      customers: rCustomers,
      vehicles: rVehicles,
      solution: rSolution,
    };
    downloadFile(`VRP实验方案_${rScenario.id}.json`, JSON.stringify(payload, null, 2), 'application/json');
  };

  const handleExportMarkdown = () => {
    const md = `# 供应链物流配送优化实验报告（${rScenario.title}）

## 一、实验背景与模型参数设定
- **行业案例切片**: ${rScenario.title}（${rScenario.category}）
- **场景概述**: ${rScenario.summary}
- **优化模型与算法**: ${rConfig.modelType} · ${ALGORITHM_LABELS[rSolution.algorithm]}
- **运行参数**: 发车时刻 ${formatMinutes(rConfig.startTimeMin)} · 均速 ${rConfig.speedKmh} km/h · 绕行系数 ${rConfig.tortuosity} · 距离度量 ${rConfig.metric === 'manhattan' ? '曼哈顿距离' : '欧氏距离'}
- **夜间禁行约束**: ${
      rConfig.nightBanEnabled
        ? `已启用自动规避（${formatMinutes(rConfig.nightBanStartMin)}–${formatMinutes(rConfig.nightBanEndMin)}）`
        : '未启用'
    }

## 二、原始配送网络与节点数据概览
- **配送中心数**: ${rDepots.length} 座（${rDepots.map((d) => `${d.id} ${d.name}`).join('、')}）
- **客户节点数**: ${rCustomers.length} 个 · **总需求量**: ${totalDemand} ${rScenario.unitLabel}
- **可用车队规模**: ${rVehicles.filter((v) => v.enabled).length} 辆 · **车队总核载**: ${totalFleetCap} ${rScenario.unitLabel}

## 三、核心运行指标与 KPI 综合评估
| 评价指标 | 数值 |
| --- | --- |
| 启用车辆数 | ${rSolution.kpis.activeVehicles} / ${rSolution.kpis.totalVehicles} 辆 |
| 总行驶里程 | ${rSolution.kpis.totalDistanceKm} km |
| 车队平均满载率 | ${rSolution.kpis.avgLoadRate}% |
| 时间窗准点率 | ${rSolution.kpis.onTimeRate}%（延误 ${rSolution.kpis.delayedStops} 站） |
| 禁行规避等待时长 | ${rSolution.kpis.totalNightBanWaitMin} 分钟 |
| 总配送成本 | ¥${rSolution.kpis.totalCost.toFixed(2)} |
| 预计碳排放 | ${rSolution.kpis.totalCarbonKg} kg CO₂ |

## 四、配送网络拓扑与路径规划摘要
- 覆盖节点数: ${rSolution.kpis.totalStops} / ${rCustomers.length} 个客户点（未分配 ${rSolution.unassignedIds.length} 个）
- 各路线空间分布与节点连通关系见系统报告预览第四节网络拓扑图。

## 五、分车次车辆调度与时间窗执行明细
${rSolution.routes
  .map(
    (r) =>
      `### ${r.vehicleName}（${r.typeName}）· 里程 ${r.totalDistanceKm} km · 载重 ${r.totalLoad}/${r.capacity} ${rScenario.unitLabel}（${r.loadRate}%）\n` +
      `- 完整序列: ${r.depotName} → ${r.stops.map((s) => `${s.customerId}(${s.customerName})`).join(' → ')} → ${r.depotName}\n` +
      `- 时序表现: 提前等待 ${r.waitMinutes} 分 · 禁行规避 ${r.nightBanWaitMin} 分 · 延误 ${r.delayMinutes} 分 · 单车成本 ¥${r.totalCost.toFixed(2)}`
  )
  .join('\n\n')}

## 六、成本结构拆解与调度优化建议
- **固定启用成本**: ¥${rSolution.kpis.fixedCost}
- **燃油/制冷能耗成本**: ¥${rSolution.kpis.fuelCost}
- **时间窗违约惩罚**: ¥${rSolution.kpis.penaltyCost}

${recommendations.map((rec, i) => `${i + 1}. ${rec}`).join('\n')}
`;
    downloadFile(`配送优化报告_${rScenario.category}.md`, md, 'text/markdown;charset=utf-8');
  };

  const renderSixSectionReport = (compactIdPrefix: string) => (
    <div className="space-y-6">
      {/* Document Banner */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500">
            {rScenario.category} · {rConfig.modelType} · {ALGORITHM_LABELS[rSolution.algorithm]}
            {isLive ? '（当前工作区实时数据）' : '（案例切片基准方案）'}
          </div>
          <h3 className="text-xl font-semibold text-slate-900 mt-1">
            {rScenario.title} — 车辆调度与配送优化实验报告
          </h3>
        </div>
        <div className="text-right text-xs text-slate-500 tabular-nums">
          <div>生成时间: {rSolution.timestamp}</div>
          <div>覆盖客户: {rSolution.kpis.totalStops} / {rCustomers.length} 节点</div>
        </div>
      </div>

      {/* Section 1 */}
      <section id={`${compactIdPrefix}-sec-1`} className="space-y-3">
        <h4 className="text-sm font-semibold text-slate-900">一、实验背景与模型参数设定</h4>
        <p className="text-xs text-slate-600 leading-relaxed">{rScenario.summary}</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-slate-500">求解模型 / 算法</div>
            <div className="font-medium text-slate-900 mt-0.5">
              {rConfig.modelType} · {ALGORITHM_LABELS[rSolution.algorithm].split(' ')[0]}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-slate-500">发车与均速</div>
            <div className="font-mono font-medium text-slate-900 mt-0.5">
              {formatMinutes(rConfig.startTimeMin)} · {rConfig.speedKmh} km/h
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-slate-500">路网距离度量</div>
            <div className="font-mono font-medium text-slate-900 mt-0.5">
              {rConfig.metric === 'manhattan' ? '曼哈顿' : '欧氏'} · λ={rConfig.tortuosity}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-slate-500">夜间禁行约束</div>
            <div className="font-mono font-medium text-slate-900 mt-0.5">
              {rConfig.nightBanEnabled
                ? `${formatMinutes(rConfig.nightBanStartMin)}–${formatMinutes(rConfig.nightBanEndMin)}`
                : '未启用'}
            </div>
          </div>
        </div>
      </section>

      {/* Section 2 */}
      <section id={`${compactIdPrefix}-sec-2`} className="space-y-3 pt-4 border-t border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-900">二、原始配送网络与节点数据概览</h4>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleDownloadCaseRawCsv(rScenario)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] border border-slate-200 rounded-md hover:bg-slate-50 text-slate-700"
            >
              <Download className="w-3 h-3" /> 下载本案例原始 CSV
            </button>
            <button
              onClick={() => handleDownloadCaseRawJson(rScenario)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] border border-slate-200 rounded-md hover:bg-slate-50 text-slate-700"
            >
              <Download className="w-3 h-3" /> 下载原始 JSON
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
          <div className="p-2.5 rounded-lg border border-slate-200">
            <span className="text-slate-500">配送中心：</span>
            <span className="font-mono font-semibold text-slate-900">{rDepots.length} 座</span>
          </div>
          <div className="p-2.5 rounded-lg border border-slate-200">
            <span className="text-slate-500">客户节点：</span>
            <span className="font-mono font-semibold text-slate-900">{rCustomers.length} 个</span>
          </div>
          <div className="p-2.5 rounded-lg border border-slate-200">
            <span className="text-slate-500">总配送需求：</span>
            <span className="font-mono font-semibold text-slate-900">
              {totalDemand} {rScenario.unitLabel}
            </span>
          </div>
          <div className="p-2.5 rounded-lg border border-slate-200">
            <span className="text-slate-500">车队总核载：</span>
            <span className="font-mono font-semibold text-slate-900">
              {totalFleetCap} {rScenario.unitLabel}
            </span>
          </div>
        </div>
        <div className="overflow-x-auto max-h-[210px] border border-slate-200 rounded-lg">
          <table className="w-full text-xs text-left tabular-nums">
            <thead className="bg-slate-50 sticky top-0">
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-1.5 px-3 font-medium">编号</th>
                <th className="py-1.5 px-3 font-medium">客户名称</th>
                <th className="py-1.5 px-3 font-medium">片区</th>
                <th className="py-1.5 px-3 font-medium text-right">坐标 (X,Y)</th>
                <th className="py-1.5 px-3 font-medium text-right">需求 ({rScenario.unitLabel})</th>
                <th className="py-1.5 px-3 font-medium text-right">时间窗</th>
                <th className="py-1.5 px-3 font-medium text-right">服务时长</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rCustomers.map((c) => (
                <tr key={c.id}>
                  <td className="py-1.5 px-3 font-mono text-slate-700">{c.id}</td>
                  <td className="py-1.5 px-3 text-slate-900">{c.name}</td>
                  <td className="py-1.5 px-3 text-slate-500">{c.zone}</td>
                  <td className="py-1.5 px-3 text-right font-mono text-slate-600">
                    ({c.x}, {c.y})
                  </td>
                  <td className="py-1.5 px-3 text-right font-mono">{c.demand}</td>
                  <td className="py-1.5 px-3 text-right font-mono text-slate-600">
                    {formatMinutes(c.twStart)}–{formatMinutes(c.twEnd)}
                  </td>
                  <td className="py-1.5 px-3 text-right font-mono">{c.serviceTime} min</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 3 */}
      <section id={`${compactIdPrefix}-sec-3`} className="space-y-3 pt-4 border-t border-slate-100">
        <h4 className="text-sm font-semibold text-slate-900">三、核心运行指标与 KPI 综合评估</h4>
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-4 py-1 tabular-nums text-xs">
          <div>
            <div className="text-slate-500">启用车数</div>
            <div className="text-base font-semibold font-mono text-slate-900 mt-0.5">
              {rSolution.kpis.activeVehicles} / {rSolution.kpis.totalVehicles} 辆
            </div>
          </div>
          <div>
            <div className="text-slate-500">总行驶里程</div>
            <div className="text-base font-semibold font-mono text-slate-900 mt-0.5">
              {rSolution.kpis.totalDistanceKm} km
            </div>
          </div>
          <div>
            <div className="text-slate-500">平均满载率</div>
            <div className="text-base font-semibold font-mono text-slate-900 mt-0.5">
              {rSolution.kpis.avgLoadRate}%
            </div>
          </div>
          <div>
            <div className="text-slate-500">时间窗准点率</div>
            <div className="text-base font-semibold font-mono text-slate-900 mt-0.5">
              {rSolution.kpis.onTimeRate}%
            </div>
          </div>
          <div>
            <div className="text-slate-500">预计碳排放</div>
            <div className="text-base font-semibold font-mono text-slate-900 mt-0.5">
              {rSolution.kpis.totalCarbonKg} kg
            </div>
          </div>
          <div>
            <div className="text-slate-500">总运输成本</div>
            <div className="text-base font-semibold font-mono text-blue-700 mt-0.5">
              ¥{rSolution.kpis.totalCost.toFixed(1)}
            </div>
          </div>
        </div>
      </section>

      {/* Section 4 */}
      <section id={`${compactIdPrefix}-sec-4`} className="space-y-3 pt-4 border-t border-slate-100">
        <h4 className="text-sm font-semibold text-slate-900">四、配送网络拓扑与路径规划视图</h4>
        <VrpNetworkMap
          depots={rDepots}
          customers={rCustomers}
          routes={rSolution.routes}
          unitLabel={rScenario.unitLabel}
          heightClass="h-[340px]"
        />
      </section>

      {/* Section 5 */}
      <section id={`${compactIdPrefix}-sec-5`} className="space-y-3 pt-4 border-t border-slate-100">
        <h4 className="text-sm font-semibold text-slate-900">五、分车次车辆调度与时间窗执行明细</h4>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">车次</th>
                <th className="py-2 px-3 font-medium">始发仓</th>
                <th className="py-2 px-3 font-medium">完整配送序列</th>
                <th className="py-2 px-3 font-medium text-right">载重率</th>
                <th className="py-2 px-3 font-medium text-right">里程 (km)</th>
                <th className="py-2 px-3 font-medium text-right">等待 / 延误</th>
                <th className="py-2 pl-3 font-medium text-right">单车成本 (¥)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rSolution.routes.map((r) => (
                <tr key={r.vehicleId}>
                  <td className="py-2.5 pr-3 font-medium text-slate-900 whitespace-nowrap">
                    {r.vehicleName}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{r.depotName}</td>
                  <td className="py-2.5 px-3 text-slate-700 font-mono text-[11px]">
                    {r.depotName} → {r.stops.map((s) => `${s.customerId}(${s.customerName})`).join(' → ')} → {r.depotName}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">{r.loadRate}%</td>
                  <td className="py-2.5 px-3 text-right font-mono">{r.totalDistanceKm.toFixed(1)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                    {r.waitMinutes}m / <span className={r.delayMinutes > 0 ? 'text-red-600 font-medium' : ''}>{r.delayMinutes}m</span>
                  </td>
                  <td className="py-2.5 pl-3 text-right font-mono font-semibold">
                    ¥{r.totalCost.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 6 */}
      <section id={`${compactIdPrefix}-sec-6`} className="space-y-4 pt-4 border-t border-slate-100">
        <h4 className="text-sm font-semibold text-slate-900">六、成本结构拆解与调度优化建议</h4>
        <CostStructureChart
          fixedCost={rSolution.kpis.fixedCost}
          fuelCost={rSolution.kpis.fuelCost}
          penaltyCost={rSolution.kpis.penaltyCost}
        />
        <div className="space-y-2 text-xs text-slate-700 leading-relaxed">
          {recommendations.map((rec, idx) => (
            <div key={idx} className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
              {rec}
            </div>
          ))}
        </div>
      </section>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header & Multi-Format Export Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">11. 配送报告生成与多格式方案导出</h2>
            <p className="text-xs text-slate-500 mt-1">
              支持按六大行业案例切片下载原始算例数据（CSV/JSON），并在下方或弹窗中在线预览 6 大完整章节报告。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setPreviewModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5" /> 报告全屏预览
            </button>
            <button
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" /> 导出 CSV 任务表
            </button>
            <button
              onClick={handleExportMarkdown}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" /> 导出 Markdown 报告
            </button>
            <button
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" /> 导出 JSON 方案
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" /> 打印方案
            </button>
          </div>
        </div>
        {exportStatus && (
          <div className="mt-3 text-xs text-emerald-700 font-medium">{exportStatus}</div>
        )}
      </div>

      {/* Six Case Slices & Per-Case Raw Data Download Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-slate-500" />
            <h3 className="text-sm font-semibold text-slate-900">六大案例切片与原始数据下载</h3>
          </div>
          <span className="text-xs text-slate-500">
            点击任意案例卡片切换报告预览对象，或直接下载对应原始节点与车辆数据集
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {CASE_LIBRARY.map((c) => {
            const isSelected = c.id === rScenario.id;
            const isWorkspace = c.id === activeCase.id;
            const nodeCount = isWorkspace ? customers.length : c.customers.length;
            const vehCount = isWorkspace ? vehicles.length : c.vehicles.length;

            return (
              <div
                key={c.id}
                onClick={() => setSelectedCaseId(c.id)}
                className={`p-3.5 rounded-lg border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/40'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="font-medium text-slate-700">{c.category}</span>
                    <span className="font-mono">{c.modelType} · {nodeCount} 客户 / {vehCount} 车</span>
                  </div>
                  <div className="text-xs font-semibold text-slate-900 mt-1 truncate">
                    {c.title}
                  </div>
                </div>

                <div
                  className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    onClick={() => setSelectedCaseId(c.id)}
                    className={`text-[11px] font-medium ${
                      isSelected ? 'text-blue-700' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {isSelected ? '当前预览报告' : '预览该案例报告'}
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleDownloadCaseRawCsv(c)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-slate-200 bg-white rounded hover:bg-slate-50 text-slate-700 whitespace-nowrap"
                    >
                      <Download className="w-3 h-3" /> 原始 CSV
                    </button>
                    <button
                      onClick={() => handleDownloadCaseRawJson(c)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-slate-200 bg-white rounded hover:bg-slate-50 text-slate-700 whitespace-nowrap"
                    >
                      <Download className="w-3 h-3" /> 原始 JSON
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Inline 6-Section Report Preview */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <span className="text-xs font-semibold text-slate-700">报告在线预览（6 大核心章节）</span>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {[
              { id: 'inline-sec-1', label: '一、模型设定' },
              { id: 'inline-sec-2', label: '二、原始数据' },
              { id: 'inline-sec-3', label: '三、KPI 评估' },
              { id: 'inline-sec-4', label: '四、路网视图' },
              { id: 'inline-sec-5', label: '五、调度明细' },
              { id: 'inline-sec-6', label: '六、成本建议' },
            ].map((sec) => (
              <a
                key={sec.id}
                href={`#${sec.id}`}
                className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 whitespace-nowrap"
              >
                {sec.label}
              </a>
            ))}
          </div>
        </div>

        {renderSixSectionReport('inline')}
      </div>

      {/* Fullscreen Document Preview Modal */}
      {previewModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="text-sm font-semibold text-slate-900">
                配送优化实验报告预览 · {rScenario.title}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleExportMarkdown}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" /> 导出 Markdown
                </button>
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg"
                >
                  <Printer className="w-3.5 h-3.5" /> 打印
                </button>
                <button
                  onClick={() => setPreviewModalOpen(false)}
                  className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-200/60"
                  aria-label="关闭预览"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              {renderSixSectionReport('modal')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
