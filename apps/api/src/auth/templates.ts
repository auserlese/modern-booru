import type { MailMessage } from "./mailer";

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.codePointAt(0) ?? 0};`);

/** The web app's light theme, as literal values: mail clients do not run CSS variables. */
const brand = {
  ground: "#f6f4ef",
  card: "#ece9e1",
  line: "#d4cfc0",
  lineStrong: "#a29e92",
  text: "#1a1916",
  muted: "#4a4944",
  accent: "#a14206",
  onAccent: "#fffaf2",
};

const sans = "Inter,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
const mono = "'JetBrains Mono',ui-monospace,Menlo,Consolas,monospace";

function layout(
  preheader: string,
  heading: string,
  intro: string,
  action: string,
  url: string,
  outro: string
) {
  const link = escape(url);
  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<title>${escape(heading)}</title></head>
<body bgcolor="${brand.ground}" style="margin:0;padding:0;background:${brand.ground};color:${brand.text};font-family:${sans};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${brand.ground}">${escape(preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${brand.ground}" style="background:${brand.ground}"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="width:100%;max-width:480px">
<tr><td style="padding:0 4px 20px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td width="20" height="20" bgcolor="${brand.accent}" valign="top" style="width:20px;height:20px;border-radius:10px;border:1px solid ${brand.lineStrong};background:${brand.accent};font-size:0;line-height:0"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding:3px 0 0 3px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="7" height="7" bgcolor="${brand.onAccent}" style="width:7px;height:7px;border-radius:4px;background:${brand.onAccent};font-size:0;line-height:0">&nbsp;</td></tr></table></td></tr></table></td>
<td style="padding-left:10px;font-size:15px;font-weight:600;letter-spacing:.02em;color:${brand.text};text-transform:lowercase">unibooru</td>
</tr></table>
</td></tr>
<tr><td bgcolor="${brand.card}" style="background:${brand.card};border:1px solid ${brand.line};border-radius:6px;padding:36px 32px 32px">
<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;font-weight:600;letter-spacing:-.01em;color:${brand.text}">${escape(heading)}</h1>
<p style="margin:0 0 28px;font-size:15px;line-height:1.6;color:${brand.muted}">${escape(intro)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px"><tr>
<td bgcolor="${brand.accent}" style="background:${brand.accent};border-radius:4px"><a href="${link}" style="display:inline-block;padding:13px 22px;font-size:15px;font-weight:600;line-height:1;color:${brand.onAccent};text-decoration:none;border-radius:4px">${escape(action)}</a></td>
</tr></table>
<p style="margin:0 0 8px;font-size:12px;line-height:1.5;color:${brand.muted}">Button not working? Paste this link into your browser:</p>
<p style="margin:0;padding:10px 12px;border:1px solid ${brand.line};border-radius:4px;background:${brand.ground};font-family:${mono};font-size:12px;line-height:1.5;word-break:break-all"><a href="${link}" style="color:${brand.accent};text-decoration:none">${link}</a></p>
</td></tr>
<tr><td style="padding:20px 4px 0;font-size:13px;line-height:1.6;color:${brand.muted}">${escape(outro)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${heading}\n\n${intro}\n\n${action}: ${url}\n\n${outro}\n`;

  return { html, text };
}

export function verifyEmailMessage(to: string, username: string, url: string): MailMessage {
  return {
    to,
    subject: "Verify your Unibooru email",
    ...layout(
      "One click to finish creating your account.",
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
      "Choose a new password. The link works for one hour.",
      "Reset your password",
      `Hi ${username}, use the button below to choose a new password. The link works for one hour.`,
      "Choose a new password",
      url,
      "If you did not ask for this, you can ignore this message. Your password stays as it is."
    ),
  };
}
