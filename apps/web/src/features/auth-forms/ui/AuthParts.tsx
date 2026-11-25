import { useId, useState } from "react";

import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { EyeIcon } from "@/shared/ui/components/icons";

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

type FieldProps = Omit<React.ComponentProps<"input">, "id" | "aria-invalid"> & {
  label: string;
  /** Sits at the right end of the label row: a link, or a note about the value. */
  aside?: React.ReactNode;
  error?: string | undefined;
  hint?: string | undefined;
};

/** A label row (label left, aside right), the input box with the eye toggle for passwords, and the error or hint under it. */
export function AuthField({ label, aside, error, hint, type = "text", className, ...props }: FieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  const note = error ?? hint;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-2 text-[12.5px] text-muted-foreground">
        <label htmlFor={id}>{label}</label>
        {aside}
      </div>
      <div
        data-invalid={error ? "" : undefined}
        className="flex h-[42px] items-center rounded-lg border bg-card pr-1 pl-3 transition-colors focus-within:border-border-strong focus-within:bg-muted focus-within:ring-3 focus-within:ring-ring/30 data-[invalid]:border-destructive"
      >
        <input
          id={id}
          type={isPassword && shown ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? `${id}-note` : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-subtle"
          {...props}
        />
        {isPassword ? (
          <button
            type="button"
            onClick={() => {
              setShown((value) => !value);
            }}
            aria-label={shown ? m.auth_hide_password() : m.auth_show_password()}
            className="flex size-[34px] shrink-0 items-center justify-center rounded-[3px] text-subtle outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <EyeIcon off={shown} />
          </button>
        ) : null}
      </div>
      <div
        aria-live="polite"
        id={`${id}-note`}
      >
        {error ? (
          <p className="text-xs text-destructive">{error}</p>
        ) : hint ? (
          <p className="text-xs text-subtle">{hint}</p>
        ) : null}
      </div>
    </div>
  );
}

/** A native checkbox with its sentence, which may hold links. `error` colours the sentence and is read out. */
export function AuthCheck({
  error,
  children,
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "aria-invalid"> & {
  error?: string | undefined;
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
        <input
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? id : undefined}
          className="mt-0.5 size-[15px] shrink-0 accent-primary"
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
