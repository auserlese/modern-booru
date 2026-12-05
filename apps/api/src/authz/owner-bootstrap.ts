import { Inject, Injectable } from "@nestjs/common";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { PolicyWriter } from "./policy-writer";

/**
 * `ADMIN_EMAILS`: the first verified Account with a listed address to make a request becomes owner, while the instance
 * has no owner. After one attempt per process the check is skipped: from then on an owner exists and owners decide.
 */
@Injectable()
export class OwnerBootstrap {
  private readonly emails: ReadonlySet<string>;
  private settled = false;

  constructor(
    @Inject(ENV) env: Pick<Env, "ADMIN_EMAILS">,
    @Inject(PolicyWriter) private readonly writer: PolicyWriter
  ) {
    this.emails = new Set(env.ADMIN_EMAILS);
  }

  async consider(account: { id: string; email: string; emailVerified: boolean }) {
    if (this.settled || !account.emailVerified || !this.emails.has(account.email.toLowerCase())) {
      return;
    }

    await this.writer.bootstrapOwner(account.id);
    this.settled = true;
  }
}
