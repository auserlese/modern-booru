import { m } from "~/shared/i18n";

import type { TagBudget } from "../model/tag-budget";

/** Why a tag was not added: the Source's own limit is reached, or passed where we only filter the rest. */
export function BudgetNote({ name, budget }: { name: string; budget: TagBudget }) {
  if (budget.limit === null) {
    return null;
  }

  return (
    <p className="text-warning">
      {budget.hard
        ? m.search_budget_full({ source: name, limit: budget.limit })
        : m.search_budget_soft({ source: name, limit: budget.limit })}
    </p>
  );
}
