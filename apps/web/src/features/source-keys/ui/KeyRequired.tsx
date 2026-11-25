import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { wasConnectedHere } from "@/entities/credential";
import { sourcesQuery } from "@/entities/source";
import type { SourceId } from "@/shared/api";
import { m } from "@/shared/i18n";
import { DEFAULT_SOURCE, browseHref } from "@/shared/lib/routes";
import { lastSource } from "@/shared/storage";
import { buttonVariants, Button } from "@/shared/ui/primitives/button";

import { KeyForm } from "./KeyForm";
import { AppLink } from "@/shared/ui/components/app-link";

/** The grid's place when the Source wants a key the visitor has not given. Offers the form, or another Source. */
export function KeyRequired({ source: id }: { source: SourceId }) {
  const sources = useQuery(sourcesQuery);
  const client = useQueryClient();
  const [adding, setAdding] = useState(false);
  const source = sources.data?.items.find((item) => item.id === id);
  const fallback = sources.data?.items.find((item) => item.id === DEFAULT_SOURCE);
  // Read once: the form saving a key flips it, and the grid is about to replace this anyway.
  const [expired] = useState(() => wasConnectedHere(id));

  // The list of connected Sources the dialog shows may be older than this answer.
  useEffect(() => {
    void client.invalidateQueries({ queryKey: ["credentials"] });
  }, [client]);

  const name = source?.name ?? id;

  return (
    <section
      aria-labelledby="key-required-title"
      className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center"
    >
      <h2
        id="key-required-title"
        className="text-base font-medium"
      >
        {m.key_required_title({ source: name })}
      </h2>
      <p className="text-muted-foreground">
        {expired ? m.key_required_expired({ source: name }) : m.key_required_body({ source: name })}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          aria-expanded={adding}
          onClick={() => {
            setAdding((value) => !value);
          }}
        >
          {m.source_key_add()}
        </Button>
        {fallback ? (
          <AppLink
            to={browseHref({ source: fallback.id })}
            onClick={() => {
              lastSource.write(fallback.id);
            }}
            className={buttonVariants({ variant: "outline" })}
          >
            {m.key_required_other({ source: fallback.name })}
          </AppLink>
        ) : null}
      </div>
      {adding && source ? (
        <div className="w-full text-left">
          <KeyForm
            source={source}
            onDone={() => {
              setAdding(false);
            }}
            onCancel={() => {
              setAdding(false);
            }}
          />
        </div>
      ) : null}
    </section>
  );
}
