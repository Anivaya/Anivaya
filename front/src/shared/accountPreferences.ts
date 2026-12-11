import type { AuthUser } from "../../../shared/account.ts";
import { getLanguage, setLanguage } from "./language.ts";
import { pushPreference, setPreferencesAccount } from "./preferences.ts";
import { writeFreeOnly } from "../pages/offers/visibility.ts";

/** À la connexion : les réglages du profil remplacent ceux du navigateur. */
export function applyAccountPreferences(user: AuthUser | null) {
  setPreferencesAccount(!!user);
  const saved = user?.profile.preferences;
  if (!user || !saved) return;
  if (saved.language) setLanguage(saved.language, false);
  // Langue jamais enregistrée : celle du navigateur devient celle du compte.
  else pushPreference({ language: getLanguage() });
  writeFreeOnly(user.id, saved.freeOnly);
}
