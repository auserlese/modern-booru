import { Inject, Injectable } from "@nestjs/common";
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from "@prometheus-io/client";

import type { CacheResult } from "../../sources/cache";
import type { UpstreamCall } from "../../sources/upstream-client";
import { QueueMonitor } from "../queue-monitor";
import { inSeconds, TIME_UNIT } from "../duration";

const HTTP_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30];

/**
 * Prometheus metrics, in a registry of their own (not the library's global one) so tests and the OpenAPI dump never share state.
 * Labels are bounded on purpose: the route is its pattern (`/posts/:id`), never the URL.
 */
@Injectable()
export class MetricsService {
  readonly registry = new Registry();

  private readonly http = new Histogram({
    name: "http_request_duration_seconds",
    help: "Time from request to response, by route pattern, method and status.",
    labelNames: ["method", "route", "status"],
    buckets: HTTP_BUCKETS,
    registers: [this.registry],
  });

  private readonly upstreamCalls = new Counter({
    name: "upstream_requests_total",
    help: "Requests this server sent to a Source, by Source and HTTP status (or timeout, unreachable).",
    labelNames: ["source", "status"],
    registers: [this.registry],
  });

  private readonly upstreamDuration = new Histogram({
    name: "upstream_request_duration_seconds",
    help: "How long a Source took to answer, by Source.",
    labelNames: ["source"],
    buckets: HTTP_BUCKETS,
    registers: [this.registry],
  });

  private readonly cache = new Counter({
    name: "upstream_cache_events_total",
    help: "Reads of the upstream cache, by resource and result (hit, stale, negative, miss, coalesced).",
    labelNames: ["resource", "result"],
    registers: [this.registry],
  });

  private readonly catalogRefreshes = new Counter({
    name: "catalog_refresh_total",
    help: "Catalog refreshes by Source and result (ok, failed, skipped).",
    labelNames: ["source", "result"],
    registers: [this.registry],
  });

  constructor(@Inject(QueueMonitor) monitor: QueueMonitor) {
    collectDefaultMetrics({ register: this.registry });

    const depth = new Gauge({
      name: "queue_jobs",
      help: "Jobs in each BullMQ queue by state (waiting, active, delayed, failed).",
      labelNames: ["queue", "state"],
      registers: [],
      async collect() {
        for (const queue of monitor.list()) {
          // A queue that cannot be read (Redis down) keeps its last values; readiness reports the outage.
          // oxlint-disable-next-line no-await-in-loop
          const counts = await queue.counts().catch(() => undefined);

          for (const [state, value] of Object.entries(counts ?? {})) {
            this.set({ queue: queue.name, state }, value);
          }
        }
      },
    });

    this.registry.registerMetric(depth);
  }

  observeHttp(sample: { method: string; route: string; status: number; seconds: number }) {
    this.http.observe({ method: sample.method, route: sample.route, status: String(sample.status) }, sample.seconds);
  }

  observeUpstream(call: UpstreamCall) {
    this.upstreamCalls.inc({ source: call.source, status: String(call.status) });
    this.upstreamDuration.observe({ source: call.source }, inSeconds(call.durationMs, TIME_UNIT.MILLISECOND));
  }

  observeCache(event: { resource: string; result: CacheResult }) {
    this.cache.inc(event);
  }

  observeCatalogRefresh(sample: { source: string; result: "ok" | "failed" | "skipped" }) {
    this.catalogRefreshes.inc(sample);
  }

  render(): Promise<string> {
    return this.registry.metrics();
  }
}
