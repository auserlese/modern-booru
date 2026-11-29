import type { MailMessage } from "./mailer";

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.codePointAt(0) ?? 0};`);

function layout(heading: string, intro: string, action: string, url: string, outro: string) {
  const html = `<!doctype html>
<html><body style="margin:0;background:#f6f4ef;font-family:Helvetica,Arial,sans-serif;color:#1a1916">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #d4cfc0;border-radius:6px">
<tr><td style="padding:32px">
<p style="margin:0 0 24px;font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#6b6a66">unibooru</p>
<h1 style="margin:0 0 16px;font-size:20px;font-weight:600">${escape(heading)}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.5">${escape(intro)}</p>
<p style="margin:0 0 24px"><a href="${escape(url)}" style="display:inline-block;background:#1a1916;color:#f6f4ef;text-decoration:none;padding:10px 18px;border-radius:4px;font-size:14px">${escape(action)}</a></p>
<p style="margin:0 0 8px;font-size:13px;color:#6b6a66;word-break:break-all">${escape(url)}</p>
<p style="margin:16px 0 0;font-size:13px;color:#6b6a66">${escape(outro)}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = `${heading}\n\n${intro}\n\n${action}: ${url}\n\n${outro}\n`;

  return { html, text };
}

export function verifyEmailMessage(to: string, username: string, url: string): MailMessage {
  return {
    to,
    subject: "Verify your Unibooru email",
    ...layout(
      "Confirm your email",
      `Hi ${username}, confirm this address to finish creating your Unibooru account.`,
      "Verify email",
      url,
      "If you did not create an account, you can ignore this message."
    ),
  };
}

export function resetPasswordMessage(to: string, username: string, url: string): MailMessage {
  return {
    to,
    subject: "Reset your Unibooru password",
    ...layout(
      "Reset your password",
      `Hi ${username}, use the button below to choose a new password. The link works for one hour.`,
      "Choose a new password",
      url,
      "If you did not ask for this, you can ignore this message. Your password stays as it is."
    ),
  };
}
