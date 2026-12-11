import { useCallback, useEffect, useRef, useState } from "react";
import type {
  OfferQuote,
  Plan,
  Subscription,
} from "../../../../shared/offers.ts";
import { plans } from "../../../../shared/offers.ts";
import { api } from "../../shared/services/api.ts";
import { errorMessage } from "../../shared/types.ts";
import { uiLocale } from "../../shared/i18n/locale.ts";

export const money = (amount: number) =>
  amount.toLocaleString(uiLocale(), { style: "currency", currency: "EUR" });

/** Code promo passé par un lien de notification : #abonnement/?code=… */
export const codeFromHash = () =>
  new URLSearchParams(location.hash.split("?")[1] || "").get("code") || "";

/**
 * Prix d’une offre. Sans code, il se lit dans la grille ; avec un code, l’API le
 * vérifie (validité, destinataire, utilisations) après une courte pause de saisie.
 */
export function useQuote(plan: Plan | null, code: string, email = "") {
  const [checked, setChecked] = useState<{
    key: string;
    quote?: OfferQuote;
    error?: string;
  }>({ key: "" });
  const promoCode = code.trim();
  const key = plan && promoCode ? `${plan}|${promoCode}|${email.trim()}` : "";
  useEffect(() => {
    if (!plan || !key) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api
        .offerQuote({ plan, promoCode, email: email.trim() }, controller.signal)
        .then(
          (quote) => setChecked({ key, quote }),
          (failure) => {
            if (!controller.signal.aborted)
              setChecked({ key, error: errorMessage(failure) });
          },
        );
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [plan, promoCode, email, key]);
  if (!plan) return { quote: undefined, error: "", pending: false };
  if (!key) {
    const price = plans[plan].price;
    const quote: OfferQuote = { plan, price, total: price, promo: null };
    return { quote, error: "", pending: false };
  }
  const current = checked.key === key;
  return {
    quote: current ? checked.quote : undefined,
    error: (current && checked.error) || "",
    pending: !current,
  };
}

/**
 * Abonnement du compte. L’espace est rechargé quand un code promotionnel programmé
 * devient visible, même si la page reste ouverte, puis au retour sur l’onglet.
 */
export function useSubscription(reload: () => Promise<void>) {
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const controller = useRef<AbortController | null>(null);
  const refresh = useCallback(() => {
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    return api.subscription(next.signal).then(
      (value) => {
        if (!next.signal.aborted) setSubscription(value);
      },
      () => {},
    );
  }, []);
  useEffect(() => {
    void refresh();
    const focus = () => void refresh();
    window.addEventListener("focus", focus);
    return () => {
      window.removeEventListener("focus", focus);
      controller.current?.abort();
    };
  }, [refresh]);
  const next = subscription?.nextPromotionAt;
  useEffect(() => {
    if (!next) return;
    const delay = new Date(next).getTime() - Date.now() + 500;
    const timer = setTimeout(
      () => {
        void reload().catch(() => {});
        void refresh();
      },
      Math.min(Math.max(delay, 0), 2147483647),
    );
    return () => clearTimeout(timer);
  }, [next, reload, refresh]);
  return { subscription, refresh };
}
