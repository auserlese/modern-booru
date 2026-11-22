import { capabilityLabel, capabilityOrder } from "@/entities/source";
import type { Capability } from "@/shared/api";
import { m } from "@/shared/i18n";
import { Button } from "@/shared/ui/primitives/button";

/** Every action renders; the ones the Source cannot do are disabled and say why (CONTEXT.md: Capability). */
export function PostActions({
  supported,
  sourceName,
}: {
  supported: readonly Capability[];
  sourceName: string;
}) {
  return (
    <ul className="flex flex-wrap gap-2">
      {capabilityOrder.map((capability) => {
        const enabled = supported.includes(capability);

        return (
          <li
            key={capability}
            title={enabled ? undefined : m.capability_unsupported({ source: sourceName })}
          >
            <Button
              variant="outline"
              size="sm"
              disabled={!enabled}
            >
              {capabilityLabel[capability]()}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
