import { useEffect, useState } from "react";
import type { AuthUser } from "../../../../shared/account.ts";
import { isPaidPlan } from "../../../../shared/offers.ts";
import { pushPreference } from "../../shared/preferences.ts";

export const isPaid = (user?: AuthUser | null) => isPaidPlan(user?.plan);

const CHANGED = "anivaya-visibility";
/**
 * « Gratuit uniquement » : masque les aperçus des services sur abonnement.
 * La préférence est enregistrée dans le profil du compte (et gardée dans ce navigateur
 * pour un visiteur) ; un abonné ne la voit pas.
 */
export function useFreeOnly(user?: AuthUser | null) {
  const key = "anivaya-free-only:" + (user?.id || "visitor");
  const [selected, setSelected] = useState(() => read(key));
  useEffect(() => {
    const update = () => setSelected(read(key));
    update();
    window.addEventListener(CHANGED, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(CHANGED, update);
      window.removeEventListener("storage", update);
    };
  }, [key]);
  const set = (value: boolean) => {
    setSelected(value);
    store(key, value);
    if (user) pushPreference({ freeOnly: value });
    if (value && /^#rencontres(?:\/|$)/.test(location.hash))
      location.hash = "#espace";
  };
  return [!isPaid(user) && selected, set] as const;
}
function store(key: string, value: boolean) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Stockage indisponible : la préférence vaut pour cette page.
  }
  window.dispatchEvent(new Event(CHANGED));
}
/** Réglage relu depuis le profil à la connexion. */
export function writeFreeOnly(userId: string, value: boolean) {
  const key = "anivaya-free-only:" + userId;
  if (read(key) !== value) store(key, value);
}
function read(key: string) {
  try {
    return localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
}
