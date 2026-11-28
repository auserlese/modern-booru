import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { m } from "~/shared/i18n";

export const NAME_MAX = 60;

const nameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: () => m.form_error_required() })
    .max(NAME_MAX, { error: () => m.form_error_too_long() }),
});

/** The one-box form that names or renames something: a collection, a saved search. Valid only with a name. */
export function useNameForm(name = "") {
  return useForm({
    resolver: zodResolver(nameSchema),
    defaultValues: { name },
    mode: "onChange",
  });
}
