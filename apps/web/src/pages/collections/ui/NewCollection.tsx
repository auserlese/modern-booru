import { useState } from "react";
import { useNavigate } from "react-router";

import { useCreateCollection } from "~/entities/collection";
import { useCapture } from "~/shared/analytics";
import { m } from "~/shared/i18n";
import { NAME_MAX, useNameForm } from "~/shared/lib/name-form";
import { describeError } from "~/shared/ui/components/describe-error";
import { InputWithAction } from "~/shared/ui/components/InputWithAction";
import { Button } from "~/shared/ui/primitives/button";

const SUGGESTIONS = [m.collections_suggest_1, m.collections_suggest_2, m.collections_suggest_3];

/**
 * Names a new Collection and opens it, so the next thing on screen is the empty Collection that says how to fill it.
 * `suggest` offers three names for an Account's first one.
 */
export function NewCollection({ suggest, onCancel }: { suggest: boolean; onCancel?: () => void }) {
  const create = useCreateCollection();
  const navigate = useNavigate();
  const capture = useCapture();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, setValue, formState } = useNameForm();

  const submit = handleSubmit(async ({ name }) => {
    setError(null);

    try {
      const created = await create.mutateAsync(name);

      capture("collection:collection_create");
      void navigate(`/collections/${created.id}`);
    } catch (failure) {
      setError(describeError(failure, ""));
    }
  });

  return (
    <div className="flex flex-col gap-2.5">
      <form
        className="flex max-w-md flex-col gap-2"
        onSubmit={(event) => void submit(event)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && onCancel) {
            event.stopPropagation();
            onCancel();
          }
        }}
      >
        <InputWithAction
          label={m.collections_new_label()}
          action={m.collections_create()}
          actionDisabled={!formState.isValid || create.isPending}
          invalid={error !== null}
          maxLength={NAME_MAX}
          autoFocus
          autoComplete="off"
          placeholder={m.collections_new_placeholder()}
          {...register("name")}
        />
        {error ? (
          <p
            role="alert"
            className="text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}
      </form>
      {suggest ? (
        <ul
          aria-label={m.collections_suggest_label()}
          className="flex flex-wrap gap-1.5"
        >
          {SUGGESTIONS.map((suggestion) => (
            <li key={suggestion()}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => {
                  setValue("name", suggestion(), { shouldValidate: true });
                }}
              >
                {suggestion()}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
