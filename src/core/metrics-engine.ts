/**
 * 메트릭 엔진 — Prometheus 호환 텍스트 export + 내부 카운터/게이지/히스토그램
 */

interface Counter { name: string; help: string; value: number; labels?: Record<string, string>; }
interface Gauge { name: string; help: string; value: number; labels?: Record<string, string>; }
interface Histogram { name: string; help: string; buckets: number[]; values: number[]; sum: number; count: number; }

export class MetricsEngine {
  private counters = new Map<string, Counter>();
  private gauges = new Map<string, Gauge>();
  private histograms = new Map<string, Histogram>();
  private startTime = Date.now();

  constructor() {
    // 기본 메트릭 등록
    this.registerGauge("ax_uptime_seconds", "Nova-AX server uptime in seconds");
    this.registerCounter("ax_http_requests_total", "Total HTTP requests");
    this.registerCounter("ax_http_errors_total", "Total HTTP errors");
    this.registerGauge("ax_agents_total", "Total registered agents");
    this.registerGauge("ax_agents_active", "Currently active agents");
    this.registerGauge("ax_engines_total", "Total engine modules");
    this.registerCounter("ax_tasks_completed_total", "Total completed tasks");
    this.registerCounter("ax_tasks_failed_total", "Total failed tasks");
    this.registerGauge("ax_memory_entries", "Total memory entries");
    this.registerGauge("ax_skills_total", "Total registered skills");
    this.registerGauge("ax_plugins_active", "Active plugins");
    this.registerGauge("ax_channels_connected", "Connected channels");
    this.registerGauge("ax_nco_sync_total", "NCO sync events processed");
    this.registerGauge("ax_security_blocked", "Security policy blocked actions");
    this.registerHistogram("ax_http_request_duration_ms", "HTTP request duration", [5, 10, 25, 50, 100, 250, 500, 1000]);
    this.registerGauge("ax_db_size_bytes", "SQLite database size");
    this.registerGauge("ax_process_memory_bytes", "Process memory usage");
  }

  registerCounter(name: string, help: string) {
    this.counters.set(name, { name, help, value: 0 });
  }

  registerGauge(name: string, help: string) {
    this.gauges.set(name, { name, help, value: 0 });
  }

  registerHistogram(name: string, help: string, buckets: number[]) {
    this.histograms.set(name, { name, help, buckets, values: new Array(buckets.length).fill(0), sum: 0, count: 0 });
  }

  increment(name: string, value = 1) {
    const c = this.counters.get(name);
    if (c) c.value += value;
  }

  setGauge(name: string, value: number) {
    const g = this.gauges.get(name);
    if (g) g.value = value;
  }

  observe(name: string, value: number) {
    const h = this.histograms.get(name);
    if (!h) return;
    h.sum += value;
    h.count++;
    for (let i = 0; i < h.buckets.length; i++) {
      if (value <= h.buckets[i]) h.values[i]++;
    }
  }

  /** 시스템 메트릭 자동 업데이트 */
  updateSystemMetrics(ctx: {
    agents: number; activeAgents: number; engines: number;
    completedTasks: number; failedTasks: number; memoryEntries: number;
    skills: number; activePlugins: number; connectedChannels: number;
    ncoSyncTotal: number; securityBlocked: number; dbSizeBytes: number;
  }) {
    this.setGauge("ax_uptime_seconds", (Date.now() - this.startTime) / 1000);
    this.setGauge("ax_agents_total", ctx.agents);
    this.setGauge("ax_agents_active", ctx.activeAgents);
    this.setGauge("ax_engines_total", ctx.engines);
    this.counters.set("ax_tasks_completed_total", { name: "ax_tasks_completed_total", help: "Total completed tasks", value: ctx.completedTasks });
    this.counters.set("ax_tasks_failed_total", { name: "ax_tasks_failed_total", help: "Total failed tasks", value: ctx.failedTasks });
    this.setGauge("ax_memory_entries", ctx.memoryEntries);
    this.setGauge("ax_skills_total", ctx.skills);
    this.setGauge("ax_plugins_active", ctx.activePlugins);
    this.setGauge("ax_channels_connected", ctx.connectedChannels);
    this.setGauge("ax_nco_sync_total", ctx.ncoSyncTotal);
    this.setGauge("ax_security_blocked", ctx.securityBlocked);
    this.setGauge("ax_db_size_bytes", ctx.dbSizeBytes);
    this.setGauge("ax_process_memory_bytes", process.memoryUsage().rss);
  }

  /** Prometheus 텍스트 포맷 export */
  toPrometheus(): string {
    const lines: string[] = [];
    for (const [, c] of this.counters) {
      lines.push(`# HELP ${c.name} ${c.help}`, `# TYPE ${c.name} counter`, `${c.name} ${c.value}`);
    }
    for (const [, g] of this.gauges) {
      lines.push(`# HELP ${g.name} ${g.help}`, `# TYPE ${g.name} gauge`, `${g.name} ${g.value}`);
    }
    for (const [, h] of this.histograms) {
      lines.push(`# HELP ${h.name} ${h.help}`, `# TYPE ${h.name} histogram`);
      for (let i = 0; i < h.buckets.length; i++) {
        lines.push(`${h.name}_bucket{le="${h.buckets[i]}"} ${h.values[i]}`);
      }
      lines.push(`${h.name}_bucket{le="+Inf"} ${h.count}`, `${h.name}_sum ${h.sum}`, `${h.name}_count ${h.count}`);
    }
    return lines.join("\n") + "\n";
  }

  /** JSON 포맷 */
  toJSON() {
    return {
      counters: Object.fromEntries([...this.counters.values()].map(c => [c.name, c.value])),
      gauges: Object.fromEntries([...this.gauges.values()].map(g => [g.name, g.value])),
      histograms: Object.fromEntries([...this.histograms.values()].map(h => [h.name, { count: h.count, sum: h.sum, avg: h.count > 0 ? h.sum / h.count : 0 }])),
    };
  }

  getStats() {
    return { counters: this.counters.size, gauges: this.gauges.size, histograms: this.histograms.size, uptimeSeconds: Math.floor((Date.now() - this.startTime) / 1000) };
  }
}
