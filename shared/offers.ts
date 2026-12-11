/**
 * Offres Anivaya et codes promotionnels, partagés entre le navigateur et l’API.
 * Les niveaux sont cumulatifs : chaque offre comprend les services des précédentes.
 */
export const planIds = ["gratuit", "plus", "famille"] as const;
export type Plan = (typeof planIds)[number];

/** Prix mensuels TTC, en euros. */
export const plans: Record<Plan, { name: string; price: number }> = {
  gratuit: { name: "Gratuit", price: 0 },
  plus: { name: "Anivaya+", price: 5.99 },
  famille: { name: "Famille", price: 9.99 },
};
export const planRank: Record<Plan, number> = {
  gratuit: 0,
  plus: 1,
  famille: 2,
};
/** Services ajoutés par chaque niveau (libellés français, clés de traduction). */
export const planBenefits: Record<Plan, readonly string[]> = {
  gratuit: [
    "Deux animaux",
    "Carnet et rappels essentiels",
    "Fiche urgence et annuaire",
  ],
  plus: [
    "Rencontres, annonces et discussions",
    "Animaux et documents illimités",
    "Fiche de garde, rappels avancés",
    "Budget et souvenirs",
  ],
  famille: [
    "Jusqu’à cinq membres",
    "Tâches et planning partagés",
    "Partages temporaires avec vos proches",
  ],
};

export const isPlan = (value: unknown): value is Plan =>
  (planIds as readonly unknown[]).includes(value);
/** Rencontres et les services sur abonnement demandent Anivaya+ ou Famille. */
export const isPaidPlan = (plan?: Plan | null) =>
  plan === "plus" || plan === "famille";

export const promoLimits = {
  code: 32,
  percentMin: 1,
  percentMax: 100,
} as const;
export const promoCodePattern = /^[A-Z0-9_-]{3,32}$/;

/** Prix d’une offre, avec la réduction d’un code le cas échéant. */
export interface OfferQuote {
  plan: Plan;
  price: number;
  total: number;
  promo: { code: string; percent: number } | null;
}
/** Abonnement du compte connecté. */
export interface Subscription extends OfferQuote {
  since: string;
  /** Prochain code promotionnel programmé pour ce compte : l’espace se recharge à cette date. */
  nextPromotionAt: string | null;
  /** Les offres payantes peuvent être souscrites (sinon : liste d’attente). */
  checkout: boolean;
}

/** Code promotionnel vu par l’administration. */
export interface Promotion {
  id: string;
  code: string;
  percent: number;
  active: boolean;
  /** Dernier jour d’utilisation (AAAA-MM-JJ), ou vide : sans limite de date. */
  expires: string;
  /** Diffusion : à tous les particuliers ou à une seule adresse ; vide tant que le code n’est pas partagé. */
  audience: "" | "all" | "user";
  recipient: string;
  maxUses: number | null;
  uses: number;
  publishedAt: string | null;
  /** Date d’affichage dans les notifications des destinataires. */
  displayAt: string | null;
}
export interface PromotionInput {
  code: string;
  percent: number;
  active: boolean;
  expires: string;
}
export interface PromotionShare {
  audience: "all" | "user";
  recipient: string;
  maxUses: number | null;
  /** Date et heure d’affichage (ISO) ; absente : immédiatement. */
  displayAt?: string;
}

/** Prix après réduction, arrondi au centime. */
export const discounted = (price: number, percent: number) =>
  Math.round(price * (1 - percent / 100) * 100) / 100;
