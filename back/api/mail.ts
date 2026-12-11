import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import nodemailer from "nodemailer";
import { databasePath } from "../database/connection.ts";
import { testingPreview } from "./preview.ts";
import { isMailAddress, mailConfiguration } from "./mail-config.ts";

export interface Mail {
  to: string;
  subject: string;
  /** Texte brut ; le HTML est produit à partir de ces paragraphes. */
  text: string;
  /** Lien principal, affiché comme bouton dans la version HTML. */
  action?: { label: string; url: string };
  /** Stable key for retryable scheduled messages. */
  idempotencyKey?: string;
}

/**
 * Adresses auxquelles aucun e-mail n’est jamais envoyé : domaines réservés aux exemples
 * (RFC 2606) et adresses explicitement exclues (comptes de démonstration).
 */
const reserved = /@([a-z0-9-]+\.)*(example|test|invalid|localhost)$/i;
const excluded = new Set<string>();
/** Exclut des adresses de tout envoi (comptes de démonstration, dont l’adresse n’est pas à nous). */
export function excludeFromMail(addresses: string[]) {
  for (const address of addresses) excluded.add(address.toLowerCase());
}

function smtp() {
  const host = process.env.SMTP_HOST;
  return host
    ? nodemailer.createTransport({
        host,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === "true",
        requireTLS: process.env.NODE_ENV === "production",
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 30_000,
        auth: process.env.SMTP_USER
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
          : undefined,
      })
    : null;
}

/** Adresse publique du site, pour les liens des e-mails. */
export const appUrl = () =>
  (process.env.APP_URL || "http://127.0.0.1:5173").replace(/\/$/, "");

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

function html(mail: Mail) {
  const paragraphs = mail.text
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p style="margin:0 0 14px">${escape(p).replace(/\n/g, "<br>")}</p>`,
    )
    .join("");
  const button = mail.action
    ? `<p style="margin:22px 0"><a href="${escape(mail.action.url)}" style="background:#1b3b8e;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700">${escape(mail.action.label)}</a></p>`
    : "";
  return `<div style="font-family:Segoe UI,Arial,sans-serif;color:#132e5c;font-size:15px;line-height:1.6;max-width:560px">${paragraphs}${button}<p style="color:#65748b;font-size:12px;margin-top:28px">Anivaya · Toute leur vie, à vos côtés.</p></div>`;
}

/**
 * Un e-mail part-il réellement ? Faux en recette, envoi désactivé, ou sans fournisseur
 * configuré (le message n’est alors que déposé dans la boîte locale de développement).
 */
export function mailDelivers() {
  if (testingPreview()) return false;
  const { provider, issues } = mailConfiguration();
  return ["smtp", "resend"].includes(provider) && issues.length === 0;
}

/** "sent" means accepted by the provider, not confirmed in the recipient inbox. */
export async function sendMail(
  mail: Mail,
): Promise<"sent" | "outbox" | "skipped" | "failed"> {
  if (testingPreview()) return "skipped";
  const config = mailConfiguration();
  if (config.provider === "disabled") return "failed";
  const to = mail.to.trim().toLowerCase();
  if (!to || reserved.test(to) || excluded.has(to)) return "skipped";
  const from = config.from || "Anivaya <no-reply@anivaya.test>";
  const text = mail.action
    ? `${mail.text}\n\n${mail.action.label} : ${mail.action.url}`
    : mail.text;
  try {
    if (config.issues.length) throw new Error(config.issues.join(" "));
    if (!isMailAddress(to) || /[\r\n]/.test(mail.subject)) throw new Error("Destinataire ou objet invalide.");
    if (mail.action && !/^https?:\/\//i.test(mail.action.url)) throw new Error("Lien de message invalide.");
    if (config.provider === "resend") {
      // Reuse both payload and key across retries, including an ambiguous timeout.
      const key = mail.idempotencyKey || randomUUID();
      const body = JSON.stringify({ from, to: [to], subject: mail.subject, text, html: html(mail), ...(config.replyTo ? { reply_to: config.replyTo } : {}) });
      for (let attempt = 0; attempt < 3; attempt++) {
        let response: Response;
        try {
          response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
              "Content-Type": "application/json",
              "Idempotency-Key": key,
            },
            body,
            signal: AbortSignal.timeout(8_000),
          });
        } catch {
          if (attempt === 2) throw new Error("Resend est injoignable après trois tentatives.");
          await delay(500 * 2 ** attempt);
          continue;
        }
        if (response.ok) {
          const result = await response.json().catch(() => null) as { id?: string } | null;
          if (typeof result?.id !== "string" || !result.id) throw new Error("Resend n’a pas confirmé la prise en charge du message.");
          return "sent";
        }
        await response.body?.cancel();
        const retryAfter = Number(response.headers.get("retry-after") || 0) * 1000;
        if (attempt === 2 || !(response.status === 429 || response.status >= 500) || retryAfter > 3000)
          throw new Error(`Resend a refusé le message (HTTP ${response.status}).`);
        await delay(Math.max(500 * 2 ** attempt, retryAfter || 0));
      }
      return "failed";
    }
    const transport = config.provider === "smtp" ? smtp() : null;
    if (transport) {
      const result = await transport.sendMail({
        from,
        to,
        subject: mail.subject,
        text,
        html: html(mail),
        ...(config.replyTo ? { replyTo: config.replyTo } : {}),
      });
      if (!result.accepted?.length || result.rejected?.length) throw new Error("SMTP n’a pas accepté le destinataire.");
      return "sent";
    }
    const outbox =
      process.env.MAIL_OUTBOX || join(dirname(databasePath()), "outbox");
    mkdirSync(outbox, { recursive: true });
    const file = join(
      outbox,
      `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}.eml`,
    );
    writeFileSync(
      file,
      `From: ${from}\nTo: ${to}\nSubject: ${mail.subject}\nContent-Type: text/plain; charset=utf-8\n\n${text}\n`,
    );
    return "outbox";
  } catch (error) {
    // SMTP errors may contain credentials, addresses or provider response text.
    console.error("Envoi d’e-mail impossible :", config.provider === "smtp" ? "échec SMTP (connexion, authentification ou destinataire)." : (error as Error).message);
    return "failed";
  }
}
