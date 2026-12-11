/** Explicit testing deployment; never inferred from a missing production setting. */
export const testingPreview = () => process.env.ANIVAYA_TESTING_PREVIEW === "1";

export const limitedLaunch = () => process.env.ANIVAYA_LIMITED_LAUNCH === "1";
export const demoAccountsEnabled = () => testingPreview() ||
  (limitedLaunch() && process.env.ANIVAYA_DEMO_ACCOUNTS === "1");
/**
 * Souscription aux offres payantes. Aucun prestataire de paiement n’est branché :
 * « simulated » enregistre l’offre sans encaissement (développement, démonstration),
 * « closed » garde tous les comptes sur l’offre gratuite. Fermée par défaut en production.
 */
export const offersCheckout = () =>
  process.env.OFFERS_CHECKOUT
    ? process.env.OFFERS_CHECKOUT === "simulated"
    : process.env.NODE_ENV !== "production" || testingPreview();
export const emailFormsAvailable = () => !testingPreview() && process.env.MAIL_PROVIDER !== "disabled";
export function aiImportAvailable() {
  const model = process.env.OPENROUTER_MODEL?.trim();
  return Boolean(process.env.OPENROUTER_API_KEY?.trim() &&
    (process.env.NODE_ENV !== "production" || testingPreview() || (model && !model.endsWith(":free"))));
}

export function previewBlocksEmailRoute(path: string, method: string | undefined, demoWorkspace = false) {
  if (emailFormsAvailable()) return false;
  return path === "/api/internal/reminders" ||
    /\/password-reset(?:\/|$)/.test(path) ||
    (method !== "GET" && (/^\/api\/public\/(contact|leads|unsubscribe-link)$/.test(path) ||
      (testingPreview() && !demoWorkspace && /^\/api\/admin\//.test(path))));
}
