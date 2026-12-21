import { Inject, Injectable } from "@nestjs/common";
import {
  type Preferences,
  type PreferencesState,
  defaultPreferences,
  preferencesSchema,
} from "@unibooru/schemas";
import { eq } from "drizzle-orm";

import { Authorizer } from "../authz/authorizer";
import type { Database } from "../db/db.module";
import { preferences, user } from "../db/schema";
import { DB } from "../db/tokens";
import { InstanceSettings } from "../settings/instance-settings.service";
import { SourceError } from "../sources/errors";

/** Preferences per Account. Turning Safe mode off is the one change that is not a plain save. */
@Injectable()
export class PreferencesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(InstanceSettings) private readonly settings: InstanceSettings,
    @Inject(Authorizer) private readonly authorizer: Authorizer
  ) {}

  /** The instance locks Safe mode on and this Account is not allowed past the lock. */
  private async lockedFor(accountId: string): Promise<boolean> {
    return (
      (await this.settings.get("safeMode.locked")) &&
      !(await this.authorizer.can(
        { kind: "account", id: accountId },
        "view-unrestricted",
        "content"
      ))
    );
  }

  /** What a viewer is told about the lock: a visitor has no exemption, an Account may have one. */
  async lockFor(accountId: string | null): Promise<boolean> {
    return accountId ? this.lockedFor(accountId) : this.settings.get("safeMode.locked");
  }

  async get(accountId: string): Promise<PreferencesState> {
    const [row] = await this.db
      .select({ data: preferences.data })
      .from(preferences)
      .where(eq(preferences.userId, accountId));

    // Reparse so a row saved before a field existed still comes back complete; a damaged row falls back to defaults.
    const parsed = row ? preferencesSchema.safeParse(row.data) : undefined;

    return {
      preferences: parsed?.success ? parsed.data : defaultPreferences,
      initialized: row !== undefined,
      safeModeLocked: await this.lockedFor(accountId),
    };
  }

  /** A plain save. It may keep Safe mode off or turn it on, but never turn it off: that takes `disableSafeMode`. */
  async save(accountId: string, next: Preferences): Promise<PreferencesState> {
    const current = await this.get(accountId);

    if (current.preferences.safeMode && !next.safeMode) {
      throw new SourceError(
        "adult_confirmation_required",
        "Turning Safe mode off needs an explicit 18+ confirmation."
      );
    }

    return this.write(accountId, next);
  }

  /** Needs an Account that confirmed adulthood at sign-up; the caller adds the explicit confirmation. */
  async disableSafeMode(accountId: string): Promise<PreferencesState> {
    if (await this.lockedFor(accountId)) {
      throw new SourceError("forbidden", "Safe mode is locked on for this server.");
    }

    const [account] = await this.db
      .select({ adultConfirmed: user.adultConfirmed })
      .from(user)
      .where(eq(user.id, accountId));

    if (!account?.adultConfirmed) {
      throw new SourceError(
        "adult_confirmation_required",
        "Only an Account that confirmed it is 18 or older can turn Safe mode off."
      );
    }

    const current = await this.get(accountId);

    return this.write(accountId, { ...current.preferences, safeMode: false });
  }

  private async write(accountId: string, data: Preferences): Promise<PreferencesState> {
    await this.db
      .insert(preferences)
      .values({ userId: accountId, data })
      .onConflictDoUpdate({ target: preferences.userId, set: { data } });

    return {
      preferences: data,
      initialized: true,
      safeModeLocked: await this.lockedFor(accountId),
    };
  }
}
