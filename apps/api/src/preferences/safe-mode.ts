import { Inject, Injectable } from "@nestjs/common";

import type { Viewer } from "../auth/viewer";
import { PreferencesService } from "./preferences.service";

/**
 * Safe mode, decided on the server. A visitor is always safe. When the instance setting `safeMode.locked` is on, an
 * Account is safe unless it may `view-unrestricted` `content`; otherwise its own Preference applies. The browser never
 * gets to say which one applies.
 */
@Injectable()
export class SafeModePolicy {
  constructor(@Inject(PreferencesService) private readonly preferences: PreferencesService) {}

  async isSafe(viewer: Viewer): Promise<boolean> {
    if (!viewer.account) {
      return true;
    }

    const state = await this.preferences.get(viewer.account.id);

    return state.safeModeLocked || state.preferences.safeMode;
  }
}
