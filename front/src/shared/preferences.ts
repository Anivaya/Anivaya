import type { ProfilePreferences } from "../../../shared/account.ts";
import { api } from "./services/api.ts";

/**
 * Réglages d’affichage (langue, « Gratuit uniquement ») : gardés dans le navigateur pour
 * un visiteur, et enregistrés dans le profil dès qu’un compte est connecté.
 */
let signedIn = false;
export function setPreferencesAccount(value: boolean) {
  signedIn = value;
}
/** Enregistre un réglage dans le profil ; sans session, il reste dans ce navigateur. */
export function pushPreference(change: Partial<ProfilePreferences>) {
  if (!signedIn) return;
  // Un échec n’empêche rien : le réglage local reste appliqué et sera renvoyé au prochain changement.
  api.savePreferences(change).catch(() => {});
}
