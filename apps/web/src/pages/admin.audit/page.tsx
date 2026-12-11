import { useInfiniteQuery } from "@tanstack/react-query";
import type { AuditAction } from "@unibooru/schemas";
import { LuX } from "react-icons/lu";
import { useSearchParams } from "react-router";

import { adminRoute, auditQuery, SectionGate, usersQuery } from "~/entities/admin";
import { m } from "~/shared/i18n";
import { pageMeta } from "~/shared/lib/page-meta";
import { EmptyState } from "~/shared/ui/components/EmptyState";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { Button } from "~/shared/ui/primitives/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "~/shared/ui/primitives/combobox";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

import { actionLabel, AUDIT_ACTIONS, isAuditAction } from "./model/actions";
import { AuditList } from "./ui/AuditList";

const filtersOf = (params: URLSearchParams) => ({
  actor: params.get("actor")?.trim() ?? "",
  action: isAuditAction(params.get("action") ?? "") ? (params.get("action") ?? "") : "",
});

const route = adminRoute("audit", (client, { request }) =>
  Promise.all([
    client.prefetchInfiniteQuery(auditQuery(filtersOf(new URL(request.url).searchParams))),
    client.prefetchInfiniteQuery(usersQuery("")),
  ])
);

export const loader = route.loader;
export const clientLoader = route.clientLoader;

export const meta = () => pageMeta(m.admin_nav_audit(), { noindex: true });

const SKELETON_ROWS = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];

function AuditSkeleton() {
  return (
    <div
      aria-busy
      aria-label={m.admin_loading()}
      className="flex flex-col border-t"
    >
      {SKELETON_ROWS.map((row) => (
        <div
          key={row}
          className="flex items-center gap-4 border-b py-3.5"
        >
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-3.5 w-16 max-md:hidden" />
          <Skeleton className="h-3.5 w-36" />
          <Skeleton className="h-3.5 w-24 max-md:hidden" />
        </div>
      ))}
    </div>
  );
}

type Filters = { actor: string; action: string };

function AuditResults({
  filters,
  onClear,
  onActor,
}: {
  filters: Filters;
  onClear: () => void;
  onActor: (id: string, name: string) => void;
}) {
  const audit = useInfiniteQuery(auditQuery(filters));

  if (audit.isPending) {
    return <AuditSkeleton />;
  }

  if (audit.isLoadingError) {
    return (
      <ErrorState
        error={audit.error}
        sourceName=""
        onRetry={() => void audit.refetch()}
      />
    );
  }

  const entries = audit.data.pages.flatMap((page) => page.items);
  const filtered = filters.actor !== "" || filters.action !== "";

  if (entries.length === 0) {
    return (
      <div className="flex flex-col items-center">
        <EmptyState
          title={filtered ? m.admin_audit_none_match() : m.admin_audit_empty()}
          body={filtered ? m.admin_audit_none_match_body() : m.admin_audit_empty_body()}
        />
        {filtered ? (
          <Button
            variant="outline"
            onClick={onClear}
            className="-mt-12 pointer-coarse:h-11"
          >
            {m.admin_audit_clear()}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <AuditList
        entries={entries}
        onActor={onActor}
      />
      {audit.hasNextPage ? (
        <Button
          variant="outline"
          onClick={() => void audit.fetchNextPage()}
          disabled={audit.isFetchingNextPage}
          className="self-center pointer-coarse:h-11"
        >
          {audit.isFetchingNextPage
            ? m.admin_loading()
            : audit.isFetchNextPageError
              ? m.grid_retry_more()
              : m.admin_audit_older()}
        </Button>
      ) : (
        <p className="text-center text-xs text-subtle">{m.admin_audit_end()}</p>
      )}
    </div>
  );
}

function AuditScreen() {
  const [params, setParams] = useSearchParams();
  const filters = filtersOf(params);
  const actorName = params.get("actorName") ?? filters.actor;

  const update = (changes: Record<string, string>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);

        for (const [name, value] of Object.entries(changes)) {
          if (value) {
            next.set(name, value);
          } else {
            next.delete(name);
          }
        }

        return next;
      },
      { replace: true, preventScrollReset: true }
    );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">{m.admin_nav_audit()}</h2>
        <p className="max-w-prose text-[13px] text-pretty text-muted-foreground">{m.admin_audit_intro()}</p>
      </div>
      <div
        role="search"
        className="flex flex-wrap items-center gap-2"
      >
        <Combobox
          items={AUDIT_ACTIONS}
          value={isAuditAction(filters.action) ? filters.action : null}
          itemToStringLabel={actionLabel}
          onValueChange={(next: AuditAction | null) => update({ action: next ?? "" })}
        >
          <ComboboxInput
            placeholder={m.admin_audit_any_action()}
            aria-label={m.admin_audit_action()}
            triggerLabel={m.admin_audit_action()}
            showClear={filters.action !== ""}
            className="h-9 w-full sm:w-64 pointer-coarse:h-11"
          />
          <ComboboxContent>
            <ComboboxList>
              {(action: AuditAction) => (
                <ComboboxItem
                  key={action}
                  value={action}
                  className="pointer-coarse:py-2.5"
                >
                  <span className="flex min-w-0 flex-col">
                    <span>{actionLabel(action)}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">{action}</span>
                  </span>
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
        {filters.actor ? (
          <span className="inline-flex h-9 items-center gap-1 rounded-lg border border-border-strong pr-1 pl-3 text-[13px] pointer-coarse:h-11">
            <span className="ph-no-capture">{m.admin_audit_actor_chip({ name: actorName })}</span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={m.admin_audit_actor_clear()}
              onClick={() => update({ actor: "", actorName: "" })}
              className="pointer-coarse:size-9"
            >
              <LuX />
            </Button>
          </span>
        ) : (
          <p className="text-xs text-subtle">{m.admin_audit_actor_hint()}</p>
        )}
      </div>
      <AuditResults
        filters={filters}
        onClear={() => setParams(new URLSearchParams(), { replace: true })}
        onActor={(id, name) => update({ actor: id, actorName: name })}
      />
    </div>
  );
}

/** Who changed what and when, including refused attempts, filterable by actor and action. */
export default function AdminAuditPage() {
  return (
    <SectionGate
      section="audit"
      skeleton={<AuditSkeleton />}
    >
      <AuditScreen />
    </SectionGate>
  );
}
