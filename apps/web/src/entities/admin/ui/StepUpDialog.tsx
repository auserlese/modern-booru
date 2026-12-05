import { useMutation } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { LuShieldCheck } from "react-icons/lu";
import { z } from "zod";

import { m } from "~/shared/i18n";
import { ValidatedInput } from "~/shared/ui/components/ValidatedInput";
import { Button } from "~/shared/ui/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "~/shared/ui/primitives/dialog";

import { settleStepUp, useStepUpRequested } from "../model/step-up";

const schema = z.object({
  password: z.string().min(1, { error: () => m.form_error_required() }),
});

type Confirm = (password: string) => Promise<void>;

const statusOf = (error: unknown) =>
  typeof error === "object" && error !== null && "status" in error && typeof error.status === "number"
    ? error.status
    : undefined;

function StepUpForm({ confirm }: { confirm: Confirm }) {
  const stepUp = useMutation({ mutationFn: confirm });
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { password: "" } });
  const failure = stepUp.error
    ? statusOf(stepUp.error) === 429
      ? m.admin_step_up_too_many()
      : m.admin_error_invalid_password()
    : null;

  const submit = form.handleSubmit(async ({ password }) => {
    try {
      await stepUp.mutateAsync(password);
      settleStepUp(true);
    } catch {
      form.setFocus("password");
    }
  });

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-4"
    >
      <ValidatedInput
        form={form}
        name="password"
        type="password"
        label={m.admin_step_up_password()}
        autoComplete="current-password"
        autoFocus
      />
      {failure ? (
        <p
          role="alert"
          className="-mt-2 text-xs text-destructive"
        >
          {failure}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 max-sm:flex-col-reverse max-sm:[&>*]:h-11">
        <Button
          type="button"
          variant="ghost"
          onClick={() => settleStepUp(false)}
        >
          {m.settings_cancel()}
        </Button>
        <Button
          type="submit"
          disabled={stepUp.isPending}
        >
          {stepUp.isPending ? m.admin_step_up_checking() : m.admin_step_up_confirm()}
        </Button>
      </div>
    </form>
  );
}

/**
 * Asks for the password again when the API wants a fresh session, then lets the waiting action run again. `confirm`
 * signs the viewer in again with it; a sign-in is what makes a session fresh.
 */
export function StepUpDialog({ confirm }: { confirm: Confirm }) {
  const open = useStepUpRequested();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          settleStepUp(false);
        }
      }}
    >
      <DialogContent className="flex max-w-sm flex-col gap-5 p-5">
        <div className="flex flex-col gap-1.5">
          <span
            aria-hidden
            className="mb-1 flex size-9 items-center justify-center rounded-full bg-primary/12 text-primary"
          >
            <LuShieldCheck size={18} />
          </span>
          <DialogTitle className="text-base font-semibold">{m.admin_step_up_title()}</DialogTitle>
          <DialogDescription className="text-[13px] text-pretty text-muted-foreground">
            {m.admin_step_up_body()}
          </DialogDescription>
        </div>
        {open ? <StepUpForm confirm={confirm} /> : null}
      </DialogContent>
    </Dialog>
  );
}
