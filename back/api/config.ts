import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import type { LegalContent } from "../../shared/legal.ts";
import { demoAccountsEnabled, limitedLaunch, testingPreview } from "./preview.ts";
import { mailConfiguration } from "./mail-config.ts";
import { demoPassword } from "./demo-config.ts";

export function legalContent(): LegalContent | null {
  if (!process.env.LEGAL_CONTENT_PATH && !process.env.LEGAL_CONTENT_JSON) return null;
  const value = JSON.parse(process.env.LEGAL_CONTENT_JSON || readFileSync(process.env.LEGAL_CONTENT_PATH!, "utf8")) as LegalContent;
  const invalid = (sections: unknown) => !Array.isArray(sections) ||
    !["mentions-legales", "confidentialite"].every(id => sections.some(s => s?.id === id)) ||
    sections.some(s => !/^[a-z-]+$/.test(s?.id) || typeof s.title !== "string" || !s.title.trim() ||
      !Array.isArray(s.paragraphs) || !s.paragraphs.length || s.paragraphs.some((p: unknown) => typeof p !== "string" || !p.trim())) ||
    sections.some(s => /\[[^\]]+\]|TODO|à compléter|to be completed|example\.(com|org)|votre-domaine/i.test([s.title, ...s.paragraphs].join("\n")));
  const english = value.translations?.en;
  // "## " parts and "### " headings give each page its structure; translations keep the same one.
  const blocks = (s: { paragraphs: string[] }) => s.paragraphs.filter(p => /^#{2,3} /.test(p)).map(p => p.split(" ")[0]).join();
  if (value.reviewed !== true || invalid(value.sections) ||
    (english !== undefined && (invalid(english) || english.length !== value.sections.length ||
      value.sections.some(s => !english.some(e => e.id === s.id && blocks(e) === blocks(s))))))
    throw new Error("LEGAL_CONTENT_PATH must contain reviewed, complete legal sections without placeholders.");
  return value;
}

/** Fail before binding a port rather than silently running development defaults. */
export function validateProductionConfig() {
  if (process.env.NODE_ENV !== "production") return;
  const missing: string[] = [];
  const cloud = Boolean(process.env.DATABASE_URL);
  const preview = testingPreview();
  const limited = limitedLaunch();
  if (limited && preview) throw new Error("Public launch and testing preview are mutually exclusive.");
  if (demoAccountsEnabled()) demoPassword();
  const restricted = preview || limited;
  const mail = process.env.MAIL_PROVIDER || "smtp";
  if (restricted && (mail !== "disabled" || process.env.REMINDERS_MODE !== "disabled"))
    throw new Error("This deployment requires disabled mail and reminders.");
  if (!restricted && !["smtp", "resend"].includes(mail)) throw new Error("Unknown MAIL_PROVIDER.");
  for (const name of ["APP_URL", "PUBLIC_SITE_URL", "ALLOWED_ORIGINS", ...(cloud ? ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_STORAGE_BUCKET"] : ["DATABASE_PATH"]), ...(restricted ? [] : mail === "resend" ? ["RESEND_API_KEY", "MAIL_FROM"] : ["SMTP_HOST", "MAIL_FROM"]), "MFA_ENCRYPTION_KEY", ...(restricted || process.env.LEGAL_CONTENT_JSON ? [] : ["LEGAL_CONTENT_PATH"])])
    if (!process.env[name]?.trim()) missing.push(name);
  if (missing.length) throw new Error("Missing production configuration: " + missing.join(", "));
  if (!restricted) {
    const { issues } = mailConfiguration();
    if (issues.length) throw new Error(issues.join(" "));
  }
  const origin = (name: string) => {
    const value = new URL(process.env[name]!);
    if (value.protocol !== "https:" || value.username || value.password || value.pathname !== "/" || value.search || value.hash || /^(localhost|127\.|0\.0\.0\.0)/.test(value.hostname))
      throw new Error(name + " must be a public HTTPS origin.");
    return value.origin;
  };
  const app = origin("APP_URL");
  if (preview && !new URL(app).hostname.endsWith(".vercel.app"))
    throw new Error("Testing preview must use a Vercel testing hostname, not the public domain.");
  if (origin("PUBLIC_SITE_URL") !== app || process.env.ALLOWED_ORIGINS !== app)
    throw new Error("APP_URL, PUBLIC_SITE_URL and ALLOWED_ORIGINS must use the same HTTPS origin.");
  if (!cloud && !isAbsolute(process.env.DATABASE_PATH!)) throw new Error("DATABASE_PATH must be an absolute persistent-volume path.");
  if (cloud) {
    const url = new URL(process.env.DATABASE_URL!);
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.password)
      throw new Error("DATABASE_URL must be an authenticated PostgreSQL URL.");
    if (process.env.DATABASE_SSL === "disable" || process.env.ANIVAYA_POSTGRES_TEST === "1" || url.searchParams.has("sslmode") || url.searchParams.has("ssl"))
      throw new Error("Production PostgreSQL must verify TLS; remove SSL overrides from DATABASE_URL.");
    const storage = new URL(process.env.SUPABASE_URL!);
    if (storage.protocol !== "https:" || storage.username || storage.password || storage.pathname !== "/" || storage.search || storage.hash)
      throw new Error("SUPABASE_URL must be an HTTPS origin.");
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(process.env.SUPABASE_STORAGE_BUCKET!)) throw new Error("Invalid private storage bucket name.");
  }
  if (!/^[a-f\d]{64}$/i.test(process.env.MFA_ENCRYPTION_KEY!)) throw new Error("MFA_ENCRYPTION_KEY must be 64 hexadecimal characters.");
  if (mail === "smtp" && /exemple|example|localhost/i.test(process.env.SMTP_HOST!)) throw new Error("Configure a real SMTP_HOST.");
  if (process.env.RENDER === "true") {
    if (!cloud || (!restricted && mail !== "resend")) throw new Error("Render requires PostgreSQL/private storage and Resend HTTP email; local SQLite and SMTP are unsupported.");
    if (!/^[a-f\d]{64}$/i.test(process.env.API_PROXY_SECRET || '')) throw new Error("API_PROXY_SECRET must be 64 hexadecimal characters shared with Vercel.");
    if ((!restricted && process.env.REMINDERS_MODE !== 'external') || !/^[a-f\d]{64}$/i.test(process.env.CRON_SECRET || '')) throw new Error("Render requires REMINDERS_MODE=external and a separate 64-character CRON_SECRET.");
    if (process.env.CRON_SECRET === process.env.API_PROXY_SECRET) throw new Error("Use different proxy and cron secrets.");
  }
  if (!restricted && !/[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+/.test(process.env.MAIL_FROM!)) throw new Error("MAIL_FROM must contain a valid sender address.");
  if (process.env.ANIVAYA_EMPTY_STATE === "1") throw new Error("Empty-state mode is forbidden in production.");
  // The explicit testing preview uses fictional data and may use a free AI model.
  if (!restricted && process.env.OPENROUTER_API_KEY && (!process.env.OPENROUTER_MODEL?.trim() || process.env.OPENROUTER_MODEL.trim().endsWith(":free")))
    throw new Error("Select an explicit non-free OPENROUTER_MODEL before enabling production AI imports.");
  legalContent();
}
