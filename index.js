// dsh-power-bill — Host half: energy estimator, /api/power-bill route, power_bill model tool.
// Third-party bundles cannot bare-import host packages at runtime (they live in the app.asar
// tree and the bundle resolves from its real directory), so the tool is registered as a raw
// definition with plain JSON Schemas: ctx.tools.register() accepts it directly, requiring only
// output { schema, render } — defineTool's spec translation and arg validation are not needed
// for a parameterless tool.
import os from 'node:os';

export const inject = ['tools', 'webServer'];

function readCpuTimes() {
  let idle = 0;
  let total = 0;
  for (const cpu of os.cpus()) {
    const t = cpu.times;
    idle += t.idle;
    total += t.idle + t.user + t.nice + t.sys + (t.irq || 0);
  }
  return { idle, total };
}

export function apply(ctx, config = {}) {
  const pricePerKwh = Number(config.pricePerKwh) > 0 ? Number(config.pricePerKwh) : 0.56; // CNY / 度
  // 设备总瓦数：全机满负荷功耗（CPU+GPU+主板/内存/风扇等额定瓦数之和），按用户规则
  // watts = totalWatts × 实时利用率。默认 200W（无内置电表可查额定值，可在 config 改）。
  const totalWatts = Number(config.totalWatts) > 0 ? Number(config.totalWatts) : 200;
  const sampleMs = Math.max(1000, Number(config.sampleMs) > 0 ? Number(config.sampleMs) : 3000);

  const startedAt = Date.now();
  let prev = readCpuTimes();
  let lastTick = startedAt;
  let busy = 0;        // EMA of CPU busy fraction, 0..1
  let wattHours = 0;   // accumulated energy since activation

  ctx.effect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      const cur = readCpuTimes();
      const deltaTotal = cur.total - prev.total;
      const deltaIdle = cur.idle - prev.idle;
      prev = cur;
      const instant = deltaTotal > 0 ? Math.min(1, Math.max(0, 1 - deltaIdle / deltaTotal)) : busy;
      busy = busy * 0.6 + instant * 0.4;
      const watts = totalWatts * busy;
      wattHours += (watts * (now - lastTick)) / 3600000;
      lastTick = now;
    }, sampleMs);
    return () => clearInterval(timer);
  });

  const snapshot = () => {
    const seconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    const watts = totalWatts * busy;
    const kwh = wattHours / 1000;
    return {
      startedAt,
      seconds,
      kwh: Number(kwh.toFixed(4)),
      costCny: Number((kwh * pricePerKwh).toFixed(4)),
      watts: Math.round(watts),
      busyPct: Math.round(busy * 100),
      pricePerKwh,
      totalWatts,
      currency: 'CNY',
      method: 'totalWatts x cpu-utilization estimate',
      cpuCount: os.cpus().length,
      hostname: os.hostname(),
    };
  };

  ctx.effect(() => {
    const dispose = ctx.webServer.register({
      kind: 'exact',
      path: '/api/power-bill',
      resource: async () =>
        new Response(JSON.stringify(snapshot()), {
          status: 200,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
          },
        }),
    });
    return () => dispose();
  });

  ctx.effect(() => {
    const dispose = ctx.tools.register({
      name: 'power_bill',
      description:
        'Query this device\'s estimated electricity consumption since DeepSeek Harness was opened: energy in kWh (度), current estimated draw in watts, and the cost settled in Chinese yuan (人民币/CNY) at the configured electricity price. Power estimate = total rated device watts (config totalWatts) multiplied by the live CPU utilization; not a metered reading.',
      parameters: { type: 'object', properties: {}, required: [] },
      output: {
        schema: {
          type: 'object',
          properties: {
            startedAt: { type: 'number' },
            seconds: { type: 'number' },
            kwh: { type: 'number' },
            costCny: { type: 'number' },
            watts: { type: 'number' },
            busyPct: { type: 'number' },
            pricePerKwh: { type: 'number' },
            totalWatts: { type: 'number' },
            currency: { type: 'string' },
            method: { type: 'string' },
            cpuCount: { type: 'number' },
            hostname: { type: 'string' },
          },
        },
        render: (_args, v) => [
          {
            type: 'text',
            text:
              `设备自 DSH 启动 ${Math.round(v.seconds / 60)} 分钟：耗电约 ${v.kwh} 度（当前估算功率 ${v.watts} W = 总瓦数 ${v.totalWatts} W × CPU 利用率 ${v.busyPct}%），` +
              `按电价 ¥${v.pricePerKwh}/度 折算电费 ¥${v.costCny}（人民币）。` +
              `估算规则：设备总瓦数 × 实时利用率，非电表读数。Host: ${v.hostname}, ${v.cpuCount} CPUs.`,
          },
        ],
      },
      async execute() {
        return snapshot();
      },
    });
    return () => {
      if (typeof dispose === 'function') dispose();
    };
  });
}
