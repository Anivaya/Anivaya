export type MailProvider = "resend" | "smtp" | "outbox" | "disabled";

const address = /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/;
export const isMailAddress = (value: string) => address.test(value);
const isSender = (value: string) => !/[\r\n]/.test(value) &&
  (isMailAddress(value) || /^[^<>]+<[^<>]+>$/.test(value) && isMailAddress(value.slice(value.lastIndexOf("<") + 1, -1)));

/** Local validation only: never exposes secrets or claims the domain is verified. */
export function mailConfiguration() {
  const provider = process.env.MAIL_PROVIDER?.trim() || (process.env.SMTP_HOST?.trim() ? "smtp" : "outbox");
  const issues: string[] = [];
  const from = process.env.MAIL_FROM?.trim() || "";
  const replyTo = process.env.MAIL_REPLY_TO?.trim() || "";
  if (!["resend", "smtp", "outbox", "disabled"].includes(provider)) issues.push("MAIL_PROVIDER doit être resend, smtp, outbox ou disabled.");
  if (provider === "resend" && !process.env.RESEND_API_KEY?.trim()) issues.push("RESEND_API_KEY est manquante.");
  if (["smtp", "resend"].includes(provider) && !isSender(from)) issues.push("MAIL_FROM doit contenir une adresse d’expédition valide.");
  if (replyTo && !isMailAddress(replyTo)) issues.push("MAIL_REPLY_TO doit contenir une adresse de réponse valide.");
  if (provider === "smtp") {
    if (!process.env.SMTP_HOST?.trim()) issues.push("SMTP_HOST est manquant.");
    const port = Number(process.env.SMTP_PORT || 587);
    if (!Number.isInteger(port) || port < 1 || port > 65535) issues.push("SMTP_PORT doit être un port valide.");
    if (process.env.SMTP_SECURE && !["true", "false"].includes(process.env.SMTP_SECURE)) issues.push("SMTP_SECURE doit être true ou false.");
    if (Boolean(process.env.SMTP_USER) !== Boolean(process.env.SMTP_PASSWORD)) issues.push("SMTP_USER et SMTP_PASSWORD doivent être renseignés ensemble.");
  }
  return { provider, from, replyTo, issues };
}
