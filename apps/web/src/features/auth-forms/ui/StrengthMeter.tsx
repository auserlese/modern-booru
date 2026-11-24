import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";

import { passwordStrength } from "../model/password-strength";

const BAR = ["", "bg-destructive", "bg-primary", "bg-success", "bg-success"] as const;

/** Four bars and a word under the password field. Empty, it still reserves its row and says what is asked for. */
export function StrengthMeter({ password }: { password: string }) {
  const strength = passwordStrength(password);
  const label =
    password === ""
      ? m.auth_strength_empty()
      : [
          m.auth_strength_too_short(),
          m.auth_strength_weak(),
          m.auth_strength_fair(),
          m.auth_strength_good(),
          m.auth_strength_strong(),
        ][strength];

  return (
    <div
      className="-mt-2 flex items-center gap-2.5"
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
              "h-[3px] flex-1 rounded-[2px] bg-secondary transition-colors duration-200",
              strength >= step && password !== "" && BAR[strength]
            )}
          />
        ))}
      </div>
      <span className="min-w-20 text-right font-mono text-[11.5px] text-subtle">{label}</span>
    </div>
  );
}
