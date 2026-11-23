import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";

import { passwordStrength } from "../model/password-strength";

const BAR = ["bg-destructive", "bg-warning", "bg-warning", "bg-success", "bg-success"] as const;

export function StrengthMeter({ password }: { password: string }) {
  const strength = passwordStrength(password);
  const label = [
    m.auth_strength_too_short(),
    m.auth_strength_weak(),
    m.auth_strength_fair(),
    m.auth_strength_good(),
    m.auth_strength_strong(),
  ][strength];

  if (password === "") {
    return null;
  }

  return (
    <div
      className="flex items-center gap-3"
      data-testid="strength-meter"
      data-strength={strength}
    >
      <div
        className="flex flex-1 gap-1"
        aria-hidden
      >
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={cn(
              "h-1 flex-1 rounded-full bg-secondary",
              strength >= step && BAR[strength]
            )}
          />
        ))}
      </div>
      <span
        role="status"
        className="w-16 text-right text-xs text-muted-foreground"
      >
        {label}
      </span>
    </div>
  );
}
