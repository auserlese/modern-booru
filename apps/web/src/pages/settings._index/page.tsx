import { useEffect, useId, useState } from "react";

import { type BlacklistMode, type Theme, usePreferences } from "~/entities/account";
import { useCapture, useSessionReplay } from "~/shared/analytics";
import { ApiError } from "~/shared/api";
import { m } from "~/shared/i18n";
import { THEMES, themeClass } from "~/shared/storage";
import { describeError } from "~/shared/ui/components/describe-error";
import { Button } from "~/shared/ui/primitives/button";
import { Checkbox } from "~/shared/ui/primitives/checkbox";
import { Field, FieldContent, FieldDescription, FieldTitle } from "~/shared/ui/primitives/field";
import { Segmented } from "~/shared/ui/components/Segmented";
import { SafeModeCtaPopover } from "~/shared/ui/components/SafeModeCta";
import { SettingsSection } from "~/shared/ui/components/SettingsSection";
import { cn } from "~/shared/lib/cn";
import { Switch } from "~/shared/ui/primitives/switch";

import { BlacklistSummary } from "~/features/blacklist";

function Row({
  label,
  hint,
  children,
  labelId,
  stackOnPhone = false,
}: {
  label: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
  labelId: string;
  /** A wide control (the Blacklist's three-way choice) goes under its text on a phone instead of squeezing it. */
  stackOnPhone?: boolean;
}) {
  return (
    <Field
      orientation="horizontal"
      className={cn(
        "items-center justify-between gap-6 py-3",
        stackOnPhone && "max-sm:flex-col max-sm:items-stretch max-sm:gap-3"
      )}
    >
      <FieldContent>
        <FieldTitle id={labelId}>{label}</FieldTitle>
        {hint ? <FieldDescription className="text-xs">{hint}</FieldDescription> : null}
      </FieldContent>
      {children}
    </Field>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  const id = useId();

  return (
    <Row
      label={label}
      hint={hint}
      labelId={id}
    >
      <Switch
        aria-labelledby={id}
        checked={checked}
        disabled={disabled ?? false}
        onCheckedChange={onChange}
      />
    </Row>
  );
}

const themeLabels = (): Record<Theme, string> => ({
  dark: m.settings_theme_dark(),
  dim: m.settings_theme_dim(),
  mocha: m.settings_theme_mocha(),
  light: m.settings_theme_light(),
});

const blacklistLabels = (): Record<BlacklistMode, string> => ({
  blur: m.settings_blacklist_blur(),
  hide: m.settings_blacklist_hide(),
  show: m.settings_blacklist_show(),
});

/** Turning Safe mode off is the one setting that needs the person to say they are an adult, out loud. */
function SafeModeRow() {
  const { preferences, isAccount, safeModeLocked, safeModeEnforced, update, turnSafeModeOff } =
    usePreferences();
  const [confirming, setConfirming] = useState(false);
  const [adult, setAdult] = useState(false);
  const [error, setError] = useState<string>();
  const labelId = useId();
  const capture = useCapture();
  const locked = safeModeEnforced || !isAccount;

  // Who meets the wall: a guest (no account to unlock it with) or a server that keeps Safe mode on for everyone.
  useEffect(() => {
    if (locked) {
      capture("safety:safe_mode_lock_view", {
        is_account: isAccount,
        safe_mode_locked: safeModeEnforced,
        surface: "settings",
      });
    }
  }, [capture, locked, isAccount, safeModeEnforced]);

  const confirm = async () => {
    setError(undefined);

    try {
      await turnSafeModeOff();
      setConfirming(false);
      setAdult(false);
    } catch (failure: unknown) {
      setError(failure instanceof ApiError ? describeError(failure, "") : m.error_generic());
    }
  };

  return (
    <div>
      <Row
        label={m.settings_safe_label()}
        hint={
          safeModeEnforced
            ? m.settings_safe_locked_hint()
            : !isAccount
              ? m.settings_safe_anonymous_hint()
              : preferences.safeMode
                ? m.settings_safe_hint()
                : m.settings_safe_off_hint()
        }
        labelId={labelId}
      >
        {safeModeEnforced ? (
          // A disabled control eats the tap; the button around it catches it and says why.
          <SafeModeCtaPopover
            onOpenChange={(open) => {
              if (open) {
                capture("safety:safe_mode_lock_view", {
                  is_account: isAccount,
                  safe_mode_locked: true,
                  surface: "settings_popover",
                });
              }
            }}
            trigger={
              <button
                type="button"
                data-attr="safe-mode-switch"
                aria-label={m.settings_safe_locked_tap()}
                className="-m-2 shrink-0 rounded-full p-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <Switch
                  aria-hidden
                  tabIndex={-1}
                  checked
                  disabled
                  className="pointer-events-none"
                />
              </button>
            }
          />
        ) : (
          <Switch
            aria-labelledby={labelId}
            checked={preferences.safeMode || safeModeLocked}
            data-attr="safe-mode-switch"
            disabled={!isAccount}
            onCheckedChange={(next) => {
              if (next) {
                setConfirming(false);
                update({ safeMode: true });
              } else {
                setConfirming(true);
              }
            }}
          />
        )}
      </Row>
      {confirming && preferences.safeMode ? (
        <div
          role="group"
          aria-label={m.settings_safe_confirm_title()}
          className="mb-3 flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3"
        >
          <p className="text-sm font-medium">{m.settings_safe_confirm_title()}</p>
          <p className="text-xs text-muted-foreground">{m.settings_safe_confirm_body()}</p>
          <label className="flex cursor-pointer items-center gap-2.5 text-sm">
            <Checkbox
              checked={adult}
              onCheckedChange={setAdult}
            />
            <span>{m.settings_safe_confirm_check()}</span>
          </label>
          {error ? (
            <p
              role="alert"
              className="text-xs text-destructive"
            >
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={!adult}
              onClick={() => void confirm()}
            >
              {m.settings_safe_confirm_action()}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setConfirming(false);
                setAdult(false);
              }}
            >
              {m.settings_cancel()}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** One card per Theme: a miniature of the page in that Theme's own tokens. */
function ThemePicker() {
  const { preferences, update } = usePreferences();
  const labels = themeLabels();

  return (
    <div
      role="group"
      aria-label={m.settings_theme_label()}
      className="grid grid-cols-2 gap-3 py-3 sm:grid-cols-[repeat(4,minmax(0,9.5rem))]"
    >
      {THEMES.map((theme) => {
        const selected = preferences.theme === theme;

        return (
          <button
            key={theme}
            type="button"
            aria-pressed={selected}
            onClick={() => {
              update({ theme });
            }}
            className={cn(
              "flex flex-col gap-2 rounded-lg border p-0 pb-2 text-left text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              selected
                ? "border-primary text-foreground"
                : "text-muted-foreground hover:border-border-strong hover:text-foreground"
            )}
          >
            <span
              aria-hidden
              className={cn(
                themeClass(theme),
                "flex flex-col gap-2 rounded-t-[calc(var(--radius-lg)-1px)] bg-background p-3"
              )}
            >
              <span className="h-1 w-3/5 rounded-full bg-foreground" />
              <span className="h-1 w-2/5 rounded-full bg-primary" />
              <span className="mt-1 grid grid-cols-3 gap-1">
                <span className="h-10 rounded-xs bg-secondary" />
                <span className="h-10 rounded-xs bg-secondary" />
                <span className="h-10 rounded-xs bg-secondary" />
              </span>
            </span>
            <span className="px-2.5">{labels[theme]}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Every Preference of the Account (or of this browser), grouped by what it changes. */
export default function GeneralSettings() {
  const { preferences, update, isAccount } = usePreferences();
  const blacklistId = useId();
  const [replayAllowed, setReplayAllowed] = useSessionReplay();

  return (
    <div className="flex flex-col gap-10">
      {isAccount ? null : (
        <p className="-mb-4 text-xs text-muted-foreground">{m.settings_local_note()}</p>
      )}
      <SettingsSection title={m.settings_group_content()}>
        <SafeModeRow />
        <Row
          label={m.settings_blacklist_label()}
          hint={
            <>
              {m.settings_blacklist_hint()}
              <br />
              <BlacklistSummary />
            </>
          }
          labelId={blacklistId}
          stackOnPhone
        >
          <Segmented
            label={m.settings_blacklist_label()}
            value={preferences.blacklistMode}
            options={(["blur", "hide", "show"] as const).map((value) => ({
              value,
              label: blacklistLabels()[value],
            }))}
            onChange={(blacklistMode) => {
              update({ blacklistMode });
            }}
          />
        </Row>
        <ToggleRow
          label={m.settings_notes_label()}
          hint={m.settings_notes_hint()}
          checked={preferences.translationNotes}
          onChange={(translationNotes) => {
            update({ translationNotes });
          }}
        />
      </SettingsSection>
      <SettingsSection title={m.settings_group_grid()}>
        <ToggleRow
          label={m.settings_visited_label()}
          hint={m.settings_visited_hint()}
          checked={preferences.visitedMarks}
          onChange={(visitedMarks) => {
            update({ visitedMarks });
          }}
        />
        <ToggleRow
          label={m.settings_peek_label()}
          hint={m.settings_peek_hint()}
          checked={preferences.hoverPeek}
          onChange={(hoverPeek) => {
            update({ hoverPeek });
          }}
        />
        <ToggleRow
          label={m.settings_gif_hover_label()}
          hint={m.settings_gif_hover_hint()}
          checked={preferences.animateGifsOnHover}
          onChange={(animateGifsOnHover) => {
            update({ animateGifsOnHover });
          }}
        />
      </SettingsSection>
      <SettingsSection title={m.settings_group_detail()}>
        <ToggleRow
          label={m.settings_autoplay_label()}
          hint={m.settings_autoplay_hint()}
          checked={preferences.autoplayVideos}
          onChange={(autoplayVideos) => {
            update({ autoplayVideos });
          }}
        />
      </SettingsSection>
      <SettingsSection title={m.settings_group_privacy()}>
        <ToggleRow
          label={m.settings_replay_label()}
          hint={m.settings_replay_hint()}
          checked={replayAllowed}
          onChange={setReplayAllowed}
        />
      </SettingsSection>
      <SettingsSection title={m.settings_group_appearance()}>
        <ThemePicker />
      </SettingsSection>
    </div>
  );
}
