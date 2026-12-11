import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFile } from 'child_process';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '2mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Module 09: Execute Python solver script safely inside the project
app.post('/api/python/run', (req, res) => {
  const { code } = req.body as { code?: string };
  if (!code || typeof code !== 'string') {
    return res.status(400).json({ error: '缺少可执行的 Python 代码内容。' });
  }
  if (code.length > 60000) {
    return res.status(400).json({ error: 'Python 代码长度超出限制。' });
  }

  const startedAt = Date.now();
  execFile(
    'python3',
    ['-c', code],
    { timeout: 5000, maxBuffer: 1024 * 1024 },
    (error, stdout, stderr) => {
      const durationMs = Date.now() - startedAt;
      const exitCode =
        error && typeof (error as { code?: unknown }).code === 'number'
          ? (error as { code: number }).code
          : error
          ? 1
          : 0;
      res.json({
        exitCode,
        durationMs,
        stdout: stdout || '',
        stderr: stderr || (error && !stderr ? error.message : ''),
      });
    }
  );
});

// Module 09: Server-side Mathematical Verification Engine (Python-equivalent solver check)
app.post('/api/solver/verify', (req, res) => {
  try {
    const {
      depots,
      customers,
      routes,
      config,
    } = req.body as {
      depots: Array<{ id: string; name: string; x: number; y: number }>;
      customers: Array<{
        id: string;
        name: string;
        x: number;
        y: number;
        demand: number;
        serviceTime: number;
        twStart: number;
        twEnd: number;
      }>;
      routes: Array<{
        vehicleId: string;
        vehicleName: string;
        depotId: string;
        capacity: number;
        stopIds: string[];
      }>;
      config: {
        metric: 'euclidean' | 'manhattan';
        tortuosity: number;
        speedKmh: number;
        fuelCostPerKm: number;
        fixedVehicleCost: number;
        timePenaltyPerMin: number;
        startTimeMin?: number;
        nightBanEnabled?: boolean;
        nightBanStartMin?: number;
        nightBanEndMin?: number;
      };
    };

    if (!Array.isArray(depots) || !Array.isArray(customers) || !Array.isArray(routes)) {
      return res.status(400).json({ error: '请求数据结构不完整，缺少站点或路线信息。' });
    }

    const nodeMap = new Map<string, { id: string; name: string; x: number; y: number; demand: number; serviceTime: number; twStart: number; twEnd: number }>();
    for (const d of depots) {
      nodeMap.set(d.id, { ...d, demand: 0, serviceTime: 0, twStart: 0, twEnd: 1440 });
    }
    for (const c of customers) {
      nodeMap.set(c.id, c);
    }

    const dist = (aId: string, bId: string): number => {
      const a = nodeMap.get(aId);
      const b = nodeMap.get(bId);
      if (!a || !b) return 0;
      const dx = Math.abs(a.x - b.x);
      const dy = Math.abs(a.y - b.y);
      const base = config.metric === 'manhattan' ? dx + dy : Math.hypot(dx, dy);
      return base * (config.tortuosity || 1);
    };

    const adjustNightBan = (t: number): number => {
      if (!config.nightBanEnabled) return t;
      const bStart = config.nightBanStartMin ?? 1320;
      const bEnd = config.nightBanEndMin ?? 360;
      if (bStart === bEnd) return t;
      const tod = ((t % 1440) + 1440) % 1440;
      if (bStart > bEnd) {
        if (tod < bEnd) return t + (bEnd - tod);
        if (tod >= bStart) return t + (1440 - tod) + bEnd;
      } else if (tod >= bStart && tod < bEnd) {
        return t + (bEnd - tod);
      }
      return t;
    };

    const visited = new Set<string>();
    const routeChecks: Array<{
      vehicleId: string;
      vehicleName: string;
      distanceKm: number;
      totalLoad: number;
      capacity: number;
      capacityValid: boolean;
      delayMinutes: number;
      waitMinutes: number;
      routeCost: number;
    }> = [];

    let totalDistanceKm = 0;
    let totalDelayMin = 0;
    let totalWaitMin = 0;
    let capacityViolations = 0;
    let activeVehicles = 0;

    for (const r of routes) {
      if (!r.stopIds || r.stopIds.length === 0) continue;
      activeVehicles += 1;
      let prevId = r.depotId;
      let rDist = 0;
      let rLoad = 0;
      let curTime = adjustNightBan(config.startTimeMin ?? 480);
      let rDelay = 0;
      let rWait = 0;

      for (const sid of r.stopIds) {
        visited.add(sid);
        const node = nodeMap.get(sid);
        if (!node) continue;
        const legKm = dist(prevId, sid);
        rDist += legKm;
        const travelMin = (legKm / Math.max(10, config.speedKmh)) * 60;
        curTime = adjustNightBan(curTime + travelMin);

        if (curTime < node.twStart) {
          rWait += node.twStart - curTime;
          curTime = node.twStart;
        } else if (curTime > node.twEnd) {
          rDelay += curTime - node.twEnd;
        }
        curTime = adjustNightBan(curTime + node.serviceTime);
        rLoad += node.demand;
        prevId = sid;
      }

      rDist += dist(prevId, r.depotId);
      const capOk = rLoad <= r.capacity + 1e-6;
      if (!capOk) capacityViolations += 1;

      const rCost =
        config.fixedVehicleCost +
        rDist * config.fuelCostPerKm +
        rDelay * config.timePenaltyPerMin;

      totalDistanceKm += rDist;
      totalDelayMin += rDelay;
      totalWaitMin += rWait;

      routeChecks.push({
        vehicleId: r.vehicleId,
        vehicleName: r.vehicleName,
        distanceKm: Number(rDist.toFixed(2)),
        totalLoad: Number(rLoad.toFixed(1)),
        capacity: r.capacity,
        capacityValid: capOk,
        delayMinutes: Number(rDelay.toFixed(1)),
        waitMinutes: Number(rWait.toFixed(1)),
        routeCost: Number(rCost.toFixed(2)),
      });
    }

    const unvisitedCount = customers.filter((c) => !visited.has(c.id)).length;
    const totalCost =
      activeVehicles * config.fixedVehicleCost +
      totalDistanceKm * config.fuelCostPerKm +
      totalDelayMin * config.timePenaltyPerMin;

    res.json({
      verified: capacityViolations === 0 && unvisitedCount === 0,
      summary: {
        activeVehicles,
        totalCustomers: customers.length,
        coveredCustomers: visited.size,
        unvisitedCount,
        capacityViolations,
        totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
        totalWaitMin: Number(totalWaitMin.toFixed(1)),
        totalDelayMin: Number(totalDelayMin.toFixed(1)),
        totalCost: Number(totalCost.toFixed(2)),
      },
      routeChecks,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Solver verify error:', err);
    res.status(500).json({ error: '求解校验计算异常。' });
  }
});

// Module 10: AI Delivery Diagnosis (Structured Gemini Output)
app.post('/api/ai/diagnose', async (req, res) => {
  try {
    const ai = getGeminiClient();
    const { contextSummary } = req.body as { contextSummary: Record<string, unknown> };

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `你是一位资深的供应链运筹学与城市物流调度专家。请基于以下VRP物流配送实验方案数据，进行深度诊断并给出可落地的优化建议（全部使用简体中文）：\n\n${JSON.stringify(contextSummary, null, 2)}`,
      config: {
        systemInstruction:
          '请输出严谨、专业、量化的供应链物流调度诊断报告，重点关注：路径迂回或交叉异常、车辆满载率不均、时间窗等待与延误瓶颈、模型与算法选型建议。语言简明扼要。',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveSummary: {
              type: Type.STRING,
              description: '当前配送方案的整体诊断摘要（2-3句话，含关键量化指标评价）',
            },
            anomalies: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  severity: { type: Type.STRING, description: '高 | 中 | 低' },
                  detail: { type: Type.STRING },
                },
              },
            },
            utilizationAnalysis: {
              type: Type.STRING,
              description: '车队载重率与运力配置均衡度分析',
            },
            recommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  action: { type: Type.STRING },
                  expectedImpact: { type: Type.STRING },
                },
              },
            },
            orKnowledgeTip: {
              type: Type.STRING,
              description: '结合本案例的运筹学/VRP算法理论知识导引',
            },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('AI diagnose error:', message);
    if (message.includes('GEMINI_API_KEY_MISSING')) {
      return res.status(400).json({
        error: '未检测到有效的 GEMINI_API_KEY。请在右上角 Settings > Secrets 中配置您的 API Key 后重试。',
      });
    }
    if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID') || message.includes('403') || message.includes('400')) {
      return res.status(400).json({
        error: 'Gemini API Key 校验失败或权限不足，请在 Settings > Secrets 中检查并更新密钥。',
      });
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      return res.status(429).json({
        error: 'AI 诊断请求配额已耗尽，请稍后重试或在 Settings > Secrets 中切换可用配额密钥。',
      });
    }
    res.status(500).json({ error: `AI 诊断服务调用失败：${message}` });
  }
});

// Module 10: AI Operations Research Knowledge Assistant
app.post('/api/ai/chat', async (req, res) => {
  try {
    const ai = getGeminiClient();
    const { question, contextSummary } = req.body as {
      question: string;
      contextSummary?: Record<string, unknown>;
    };

    if (!question || !question.trim()) {
      return res.status(400).json({ error: '请输入要咨询的物流优化问题。' });
    }

    const prompt = contextSummary
      ? `当前实验环境参数摘要：\n${JSON.stringify(contextSummary)}\n\n用户问题：${question}`
      : question;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          '你是供应链物流配送WebApp实验室的运筹学与算法导引助教。请用简体中文清晰、分点、结合当前实验参数解答用户的VRP建模、启发式算法（C-W节约法、遗传算法、蚁群算法、2-Opt）或车辆调度实务问题。避免空泛套话，直接给出公式直觉或实操调整建议。',
      },
    });

    res.json({ answer: response.text ?? '暂无回复内容。' });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('AI chat error:', message);
    if (message.includes('GEMINI_API_KEY_MISSING')) {
      return res.status(400).json({
        error: '未检测到有效的 GEMINI_API_KEY，请在 Settings > Secrets 面板配置。',
      });
    }
    res.status(500).json({ error: `AI 导引服务异常：${message}` });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
