import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchLogRecordProcessor, LoggerProvider } from "@opentelemetry/sdk-logs";

import { posthogConfig } from "./posthog-config.server";

const logProvider = posthogConfig
  ? new LoggerProvider({
      resource: resourceFromAttributes({
        "service.name": "unibooru-web",
      }),
      processors: [
        new BatchLogRecordProcessor({
          exporter: new OTLPLogExporter({
            url: `${posthogConfig.host.replace(/\/$/, "")}/i/v1/logs`,
            headers: { Authorization: `Bearer ${posthogConfig.token}` },
          }),
        }),
      ],
    })
  : null;

// This provider is intentionally separate from global and application loggers: only records
// emitted through posthogServerLogger are exported to PostHog.
export const posthogServerLogger = logProvider?.getLogger("unibooru.server.render");

const shutdownLogging = () => {
  void logProvider?.shutdown().catch(() => {});
};

process.once("SIGTERM", shutdownLogging);
process.once("SIGINT", shutdownLogging);
