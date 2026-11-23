import { createTransport } from "nodemailer";

export type MailMessage = { to: string; subject: string; text: string; html: string };

/** Outgoing mail. Mailpit in development, any SMTP server in production (both are just `SMTP_URL`). */
export type Mailer = { send(message: MailMessage): Promise<void> };

export function createSmtpMailer(smtpUrl: string, from: string): Mailer {
  const transport = createTransport(smtpUrl);

  return {
    async send(message) {
      await transport.sendMail({ from, ...message });
    },
  };
}
