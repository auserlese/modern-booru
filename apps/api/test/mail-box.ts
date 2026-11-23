import type { Mailer, MailMessage } from "../src/auth/mailer";

/** A Mailer that keeps what it was asked to send, so a test can read the verification and reset links. */
export class MailBox implements Mailer {
  readonly sent: MailMessage[] = [];

  send(message: MailMessage): Promise<void> {
    this.sent.push(message);

    return Promise.resolve();
  }

  /** The first link in the newest message to `to`, as the person would click it. */
  linkTo(to: string): string {
    const message = this.sent.findLast((item) => item.to === to);
    const link = message ? /https?:\/\/\S+/.exec(message.text)?.[0] : undefined;

    if (!link) {
      throw new Error(`No mail with a link was sent to ${to}.`);
    }

    return link;
  }
}
