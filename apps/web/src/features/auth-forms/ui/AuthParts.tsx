import { useId } from "react";

import { cn } from "@/shared/lib/cn";
import { Field } from "@/shared/ui/components/Field";
import { Checkbox } from "@/shared/ui/primitives/checkbox";

import { authButton } from "./auth-styles";
import { AppLink } from "@/shared/ui/components/app-link";

/** The title and the sentence under it that open every auth step. `step` adds the small "Step 2 of 2" line above. */
export function AuthIntro({
  title,
  step,
  children,
}: {
  title: string;
  step?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      {step ? (
        <p className="font-mono text-[11px] tracking-[0.06em] text-primary uppercase">{step}</p>
      ) : null}
      <h1 className="mt-1 mb-1.5 text-2xl font-semibold tracking-[-0.015em]">{title}</h1>
      <p className="text-[13.5px] leading-normal text-pretty text-muted-foreground [&_b]:font-medium [&_b]:text-foreground">
        {children}
      </p>
    </div>
  );
}

/** The shared field in the auth pages' skin: a quiet label row, a taller box on the card colour. */
export function AuthField(props: React.ComponentProps<typeof Field>) {
  return (
    <Field
      labelClassName="text-[12.5px] font-normal text-muted-foreground"
      {...props}
      groupClassName={cn("h-[42px] bg-card dark:bg-card", props.groupClassName)}
    />
  );
}

/** A checkbox with its sentence, which may hold links. `error` colours the sentence and is read out. */
export function AuthCheck({
  error,
  children,
  ...props
}: Omit<React.ComponentProps<typeof Checkbox>, "aria-invalid" | "children"> & {
  error?: string | undefined;
  children: React.ReactNode;
}) {
  const id = useId();

  return (
    <div className="flex flex-col gap-1.5">
      <label
        className={cn(
          "flex cursor-pointer items-start gap-2.5 text-[13px] leading-[1.45]",
          error ? "text-destructive" : "text-muted-foreground"
        )}
      >
        <Checkbox
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? id : undefined}
          className="mt-0.5 shrink-0"
          {...props}
        />
        <span>{children}</span>
      </label>
      <p
        id={id}
        aria-live="polite"
        className="text-xs text-destructive empty:hidden"
      >
        {error}
      </p>
    </div>
  );
}

function Spin() {
  return (
    <span
      aria-hidden
      className="size-4 animate-spin rounded-full border-2 border-primary-foreground/25 border-t-primary-foreground"
    />
  );
}

/** The step's button. While `busy` it shows a spinner, stays labelled, and cannot be pressed again. */
export function AuthButton({
  variant = "solid",
  busy = false,
  children,
  ...props
}: React.ComponentProps<"button"> & { variant?: "solid" | "ghost"; busy?: boolean }) {
  return (
    <button
      type="submit"
      aria-busy={busy || undefined}
      {...props}
      disabled={busy || props.disabled}
      className={authButton(variant)}
    >
      {busy ? <Spin /> : null}
      {children}
    </button>
  );
}

/** The quiet link above a form that leads back one step. */
export function AuthBack({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <AppLink
      to={to}
      className="inline-flex items-center gap-1 self-start rounded-md text-[12.5px] text-subtle outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <span aria-hidden>‹</span>
      {children}
    </AppLink>
  );
}

/** The line under a form: a question and the link that answers it. */
export function AuthFoot({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-center text-[13px] text-subtle [&_a]:text-foreground [&_a]:underline-offset-2 [&_a]:hover:underline">
      {children}
    </p>
  );
}

/** The check in a circle that closes a flow: the password is updated, the email is verified. */
export function AuthDone() {
  return (
    <div
      aria-hidden
      className="flex size-12 items-center justify-center rounded-full bg-success/15 text-[22px] text-success"
    >
      ✓
    </div>
  );
}
