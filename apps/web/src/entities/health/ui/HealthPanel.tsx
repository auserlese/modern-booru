import { useQuery } from "@tanstack/react-query";

import { m } from "@/shared/i18n";
import { Button } from "@/shared/ui/primitives/button";

import { healthQuery } from "../api/health-query";

const statusLabel = {
  ok: m.health_status_ok,
  degraded: m.health_status_degraded,
  up: m.health_service_up,
  down: m.health_service_down,
};

export function HealthPanel() {
  const { data, isPending, isError, refetch } = useQuery(healthQuery);

  return (
    <section
      aria-labelledby="health-heading"
      className="rounded-xl border bg-card p-5 text-card-foreground"
    >
      <h2
        id="health-heading"
        className="text-base font-semibold"
      >
        {m.health_heading()}
      </h2>

      {isPending ? (
        <p className="mt-3 text-muted-foreground">{m.health_loading()}</p>
      ) : isError ? (
        <div className="mt-3 flex items-center gap-3">
          <p
            role="alert"
            className="text-destructive"
          >
            {m.health_error()}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void refetch()}
          >
            {m.health_retry()}
          </Button>
        </div>
      ) : (
        <div className="mt-3 space-y-1">
          <p className="font-medium">{m.health_overall({ status: statusLabel[data.status]() })}</p>
          <ul className="font-mono text-sm text-muted-foreground">
            <li>
              {m.health_service({
                service: m.health_service_postgres(),
                status: statusLabel[data.services.postgres](),
              })}
            </li>
            <li>
              {m.health_service({
                service: m.health_service_redis(),
                status: statusLabel[data.services.redis](),
              })}
            </li>
          </ul>
        </div>
      )}
    </section>
  );
}
