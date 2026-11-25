import { useId, useState } from "react";

import { type BlacklistMode, type Theme, usePreferences } from "@/entities/account";
import { ApiError } from "@/shared/api";
import { m } from "@/shared/i18n";
import { THEMES } from "@/shared/storage";
import { describeError } from "@/shared/ui/components/describe-error";
import { Button } from "@/shared/ui/primitives/button";
import { Checkbox } from "@/shared/ui/primitives/checkbox";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/shared/ui/primitives/dialog";
import { Segmented } from "@/shared/ui/primitives/segmented";
import { Slider } from "@/shared/ui/primitives/slider";
import { Switch } from "@/shared/ui/primitives/switch";
import { Tab, Tabs, TabsList, TabsPanel } from "@/shared/ui/primitives/tabs";

function Row({
  label,
  hint,
  children,
  labelId,
}: {
  label: string;
  hint?: string | undefined;
  children: React.ReactNode;
  labelId: string;
}) {
  return (
    <div className="flex items-center justify-between gap-6 py-3">
      <div className="min-w-0">
        <p
          id={labelId}
          className="text-sm font-medium"
        >
          {label}
        </p>
        {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </div>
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
  material: m.settings_theme_material(),
  light: m.settings_theme_light(),
});

const blacklistLabels = (): Record<BlacklistMode, string> => ({
  blur: m.settings_blacklist_blur(),
  hide: m.settings_blacklist_hide(),
  show: m.settings_blacklist_show(),
});

/** Turning Safe mode off is the one setting that needs the person to say they are an adult, out loud. */
function SafeModeRow() {
  const { preferences, isAccount, update, turnSafeModeOff } = usePreferences();
  const [confirming, setConfirming] = useState(false);
  const [adult, setAdult] = useState(false);
  const [error, setError] = useState<string>();
  const labelId = useId();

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
        hint={isAccount ? m.settings_safe_hint() : m.settings_safe_anonymous_hint()}
        labelId={labelId}
      >
        <Switch
          aria-labelledby={labelId}
          checked={preferences.safeMode}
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

function GeneralTab() {
  const { preferences, update } = usePreferences();
  const labels = themeLabels();
  const themeId = useId();
  const densityId = useId();
  const blacklistId = useId();

  return (
    <div className="divide-y">
      <Row
        label={m.settings_theme_label()}
        labelId={themeId}
      >
        <Segmented
          label={m.settings_theme_label()}
          value={preferences.theme}
          options={THEMES.map((value) => ({ value, label: labels[value] }))}
          onChange={(theme) => {
            update({ theme });
          }}
        />
      </Row>
      <Row
        label={m.settings_density_label()}
        hint={m.settings_density_hint()}
        labelId={densityId}
      >
        <div className="flex w-48 items-center gap-3">
          <Slider
            aria-labelledby={densityId}
            min={1}
            max={10}
            step={1}
            value={preferences.density}
            onValueChange={(density) => {
              update({ density });
            }}
          />
          <span
            className="w-5 text-right font-mono text-sm tabular-nums"
            data-testid="density-value"
          >
            {preferences.density}
          </span>
        </div>
      </Row>
      <SafeModeRow />
      <Row
        label={m.settings_blacklist_label()}
        hint={m.settings_blacklist_hint()}
        labelId={blacklistId}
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
    </div>
  );
}

export type SettingsTab = "general" | "sources";

export function SettingsDialog({
  open,
  onOpenChange,
  tab,
  onTabChange,
  sourcesPanel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  /** The "Sources and API keys" tab's content, composed by the page so this feature stays independent of the Source features. */
  sourcesPanel: React.ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
    >
      <DialogContent className="max-w-xl">
        <div className="flex items-center justify-between px-5 pt-4">
          <DialogTitle className="text-base font-semibold">{m.settings_title()}</DialogTitle>
          <DialogClose
            aria-label={m.detail_close()}
            className="rounded-md px-2 py-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span aria-hidden>{"×"}</span>
          </DialogClose>
        </div>
        <Tabs
          value={tab}
          onValueChange={(value) => {
            onTabChange(value === "sources" ? "sources" : "general");
          }}
          className="px-5 pb-4"
        >
          <TabsList>
            <Tab value="general">{m.settings_tab_general()}</Tab>
            <Tab value="sources">{m.settings_tab_sources()}</Tab>
          </TabsList>
          <TabsPanel value="general">
            <GeneralTab />
          </TabsPanel>
          <TabsPanel value="sources">
            {sourcesPanel}
          </TabsPanel>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
