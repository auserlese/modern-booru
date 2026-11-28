import { AppLink } from "~/shared/ui/components/app-link";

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
