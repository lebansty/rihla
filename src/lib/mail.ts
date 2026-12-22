import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { config } from "@/lib/config";

/** Email sending over SMTP (Gmail App password, Zoho, Brevo, Hostinger mail…). Off when SMTP_* is not set. */
export function mailEnabled(): boolean {
  const c = config();
  return !!(c.SMTP_HOST && c.SMTP_USER && c.SMTP_PASS);
}

let transporter: Transporter | null = null;
function transport(): Transporter {
  if (!transporter) {
    const c = config();
    transporter = nodemailer.createTransport({
      host: c.SMTP_HOST,
      port: c.SMTP_PORT,
      secure: c.SMTP_PORT === 465,
      auth: { user: c.SMTP_USER, pass: c.SMTP_PASS },
    });
  }
  return transporter;
}

export async function sendMail(to: string, subject: string, text: string, html?: string): Promise<void> {
  const c = config();
  await transport().sendMail({ from: c.MAIL_FROM || `Rihla <${c.SMTP_USER}>`, to, subject, text, html });
}

/** l***n@gmail.com — enough for the user to recognise their address, without showing it whole. */
export function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  if (!name || !domain) return email;
  return `${name[0]}${"*".repeat(Math.max(1, name.length - 2))}${name.length > 1 ? name[name.length - 1] : ""}@${domain}`;
}
