import { Inject, Injectable } from "@nestjs/common";

import type { Viewer } from "../auth/viewer";
import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { PreferencesService } from "./preferences.service";

/**
 * Safe mode, decided on the server from the Account's Preferences. Anonymous visitors are always safe, and
 * `SAFE_MODE_LOCKED` makes the whole instance safe. The browser never gets to say which one applies.
 */
@Injectable()
export class SafeModePolicy {
  constructor(
    @Inject(ENV) private readonly env: Pick<Env, "SAFE_MODE_LOCKED">,
    @Inject(PreferencesService) private readonly preferences: PreferencesService
  ) {}

  async isSafe(viewer: Viewer): Promise<boolean> {
    if (this.env.SAFE_MODE_LOCKED || !viewer.account) {
      return true;
    }

    return (await this.preferences.get(viewer.account.id)).preferences.safeMode;
  }
}
