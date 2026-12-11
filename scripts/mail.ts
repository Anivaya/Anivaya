import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { mailConfiguration, isMailAddress } from "../back/api/mail-config.ts";
import { appUrl, mailDelivers, sendMail } from "../back/api/mail.ts";
import { testingPreview } from "../back/api/preview.ts";

// No server or database is started. Checking configuration never sends a message.
async function main() {
  const { values } = parseArgs({ options: { check: { type: "boolean" }, to: { type: "string" }, env: { type: "string" } }, strict: true });
  const path = values.env || fileURLToPath(new URL("../.env", import.meta.url));
  if (existsSync(path)) process.loadEnvFile(path);
  else if (values.env) throw new Error("Fichier de configuration introuvable.");
  const { provider, issues } = mailConfiguration();
  console.log(`Fournisseur : ${provider}`);
  console.log(`Envoi configuré : ${mailDelivers() ? "oui" : "non"}`);
  if (testingPreview()) issues.push("ANIVAYA_TESTING_PREVIEW=1 bloque tous les envois.");
  if (["disabled", "outbox"].includes(provider)) issues.push("Choisir MAIL_PROVIDER=resend ou smtp pour envoyer réellement.");
  try {
    const url = new URL(appUrl());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error();
    console.log(`Adresse des liens : ${url.origin}`);
    if (url.protocol !== "https:") console.log("Les liens sont locaux ; utiliser l’adresse HTTPS publique lors du futur déploiement.");
  } catch { issues.push("APP_URL doit être une adresse HTTP(S) valide sans identifiants."); }
  for (const issue of issues) console.error(issue);
  if (issues.length) { process.exitCode = 1; return; }
  if (values.check || !values.to) {
    console.log("Configuration locale valide. Aucun message envoyé ; la clé et le domaine restent à vérifier auprès du fournisseur.");
    return;
  }
  if (!isMailAddress(values.to)) throw new Error("--to doit être une seule adresse e-mail valide.");
  const result = await sendMail({
    to: values.to,
    subject: "Test d’envoi Anivaya",
    text: "Bonjour,\n\nCe message confirme un test du système d’envoi Anivaya. Aucun compte n’a été créé et aucune donnée n’a été modifiée.\n\nVous pouvez supprimer ce message.",
    action: { label: "Ouvrir Anivaya", url: appUrl() },
  });
  if (result !== "sent") throw new Error("Le message de test n’a pas été accepté par le fournisseur.");
  console.log("Message accepté par le fournisseur. Vérifiez sa réception et le dossier indésirable ; l’acceptation ne garantit pas la livraison.");
}
main().catch(error => { console.error((error as Error).message); process.exitCode = 1; });
