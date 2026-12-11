import { createHash, randomUUID } from "node:crypto";
import type { Database, Input } from "../database/types.ts";
import type {
  OfferQuote,
  Plan,
  Promotion,
  Subscription,
} from "../../shared/offers.ts";
import {
  discounted,
  isPaidPlan,
  isPlan,
  planRank,
  plans,
  promoCodePattern,
  promoLimits,
} from "../../shared/offers.ts";
import { transaction } from "../database/connection.ts";
import { emptyStateMode } from "../database/empty-state.ts";
import { ApiError, isEmail, localToday } from "./validation.ts";
import type { Account } from "./auth.ts";

const schema = `
CREATE TABLE IF NOT EXISTS offer_meta(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS subscriptions(account TEXT PRIMARY KEY, plan TEXT NOT NULL, promo_code TEXT NOT NULL DEFAULT '', percent INTEGER NOT NULL DEFAULT 0, since TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS promo_codes(id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, percent INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1, expires TEXT NOT NULL DEFAULT '', audience TEXT NOT NULL DEFAULT '', recipient TEXT NOT NULL DEFAULT '', max_uses INTEGER, published_at TEXT, display_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS promo_redemptions(promo TEXT NOT NULL, identity TEXT NOT NULL, plan TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(promo, identity));`;

interface PromoRow {
  id: string;
  code: string;
  percent: number;
  active: number;
  expires: string;
  audience: "" | "all" | "user";
  recipient: string;
  max_uses: number | null;
  published_at: string | null;
  display_at: string | null;
}
interface SubscriptionRow {
  plan: Plan;
  promo_code: string;
  percent: number;
  since: string;
}
/** Notification d’un code promotionnel, déposée dans l’espace de son destinataire. */
export interface PromoNotice {
  id: string;
  category: "account";
  title: string;
  text: string;
  href: string;
  action: string;
  date: string;
}

/** Offres des comptes de démonstration : Anivaya+ pour les comptes de test, Famille pour son exemple. */
const demoPlans: Record<string, Plan> = {
  demo: "plus",
  "demo-2": "plus",
  "demo-3": "plus",
  "demo-family": "famille",
};
/** Codes d’exemple, jamais créés en production. */
const sampleCodes = [
  { id: "welcome10", code: "BIENVENUE10", percent: 10 },
  { id: "welcome20", code: "ANIVAYA20", percent: 20 },
];

/** Une adresse ne donne droit qu’à une utilisation : seule son empreinte est conservée. */
const identity = (email: string) =>
  createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const fail = (message: string, field?: string, status = 400): never => {
  throw new ApiError(status, message, field);
};

/**
 * Offres (Gratuit, Anivaya+, Famille) et codes promotionnels. Aucun paiement n’est
 * encaissé ici : le changement d’offre est enregistré tel quel, le règlement en ligne
 * reste à brancher.
 */
export function offerService(
  db: Database,
  /** Comptes existants, pour vérifier le destinataire d’un code et l’équipe. */
  accounts: {
    byEmail: (email: string) => Pick<Account, "id"> | undefined;
    isTeam: (account: Pick<Account, "id">) => boolean;
  },
  empty = emptyStateMode(),
  /** Souscription ouverte (simulée) ; fermée, tous les comptes restent gratuits. */
  checkout = true,
) {
  db.exec(schema);
  if (
    !empty &&
    (process.env.NODE_ENV !== "production" || db.previewDemo === "sample") &&
    !db.prepare("SELECT key FROM offer_meta WHERE key='seeded'").get()
  )
    transaction(db, () => {
      const at = new Date().toISOString();
      for (const sample of sampleCodes)
        db.prepare(
          "INSERT OR IGNORE INTO promo_codes(id,code,percent,active,created_at) VALUES (?,?,?,1,?)",
        ).run(sample.id, sample.code, sample.percent, at);
      db.prepare("INSERT INTO offer_meta VALUES ('seeded','1')").run();
    });

  const columns =
    "id,code,percent,active,expires,audience,recipient,max_uses,published_at,display_at";
  const byCode = (code: string) =>
    db
      .prepare(`SELECT ${columns} FROM promo_codes WHERE code=?`)
      .get<PromoRow>(code);
  const byId = (id: string) => {
    const row = db
      .prepare(`SELECT ${columns} FROM promo_codes WHERE id=?`)
      .get<PromoRow>(id);
    return row ?? fail("Code introuvable.", undefined, 404);
  };
  const uses = (id: string) =>
    db
      .prepare("SELECT COUNT(*) AS n FROM promo_redemptions WHERE promo=?")
      .get<{ n: number }>(id)!.n;
  const used = (id: string, email: string) =>
    Boolean(
      db
        .prepare("SELECT 1 FROM promo_redemptions WHERE promo=? AND identity=?")
        .get(id, identity(email)),
    );
  const expired = (row: PromoRow) =>
    !!row.expires && row.expires < localToday();
  const toPromotion = (row: PromoRow): Promotion => ({
    id: row.id,
    code: row.code,
    percent: row.percent,
    active: Boolean(row.active),
    expires: row.expires,
    audience: row.audience,
    recipient: row.recipient,
    maxUses: row.max_uses,
    uses: uses(row.id),
    publishedAt: row.published_at,
    displayAt: row.display_at,
  });

  function subscription(account: string): SubscriptionRow {
    return (
      db
        .prepare(
          "SELECT plan,promo_code,percent,since FROM subscriptions WHERE account=?",
        )
        .get<SubscriptionRow>(account) ?? {
        plan: demoPlans[account] ?? "gratuit",
        promo_code: "",
        percent: 0,
        since: "",
      }
    );
  }

  /** Prix d’une offre et vérification du code pour cette adresse ; rien n’est enregistré. */
  function check(planValue: unknown, codeValue: unknown, emailValue: unknown) {
    if (!isPlan(planValue)) return fail("Choisissez une offre valide.", "plan");
    const plan = planValue;
    const code =
      typeof codeValue === "string" ? codeValue.trim().toUpperCase() : "";
    const email =
      typeof emailValue === "string" ? emailValue.trim().toLowerCase() : "";
    const price = plans[plan].price;
    if (!code)
      return { quote: { plan, price, total: price, promo: null }, row: null };
    const row = code.length <= promoLimits.code ? byCode(code) : undefined;
    if (!row || !row.active || expired(row))
      return fail("Ce code est invalide, désactivé ou expiré.", "promoCode");
    if (plan === "gratuit")
      return fail(
        "Les codes promotionnels sont réservés aux offres payantes.",
        "promoCode",
      );
    if (row.audience === "user" && row.recipient !== email)
      return fail(
        email
          ? "Ce code est réservé à un autre utilisateur."
          : "Renseignez votre adresse e-mail pour vérifier ce code.",
        "promoCode",
      );
    if (email && used(row.id, email))
      return fail(
        "Vous avez déjà utilisé ce code. Une utilisation par utilisateur.",
        "promoCode",
      );
    if (row.max_uses && uses(row.id) >= row.max_uses)
      return fail(
        "La limite d’utilisation de ce code est atteinte.",
        "promoCode",
      );
    const quote: OfferQuote = {
      plan,
      price,
      total: discounted(price, row.percent),
      promo: { code: row.code, percent: row.percent },
    };
    return { quote, row };
  }

  /** Enregistre l’offre du compte et l’utilisation du code, d’un seul tenant. */
  function activate(account: string, email: string, plan: Plan, code: unknown) {
    return transaction(db, () => {
      const { quote, row } = check(plan, code, email);
      if (row) {
        if (!email.trim())
          return fail("Une adresse e-mail est nécessaire.", "promoCode");
        db.prepare(
          "INSERT INTO promo_redemptions(promo,identity,plan,at) VALUES (?,?,?,?)",
        ).run(row.id, identity(email), plan, new Date().toISOString());
      }
      db.prepare(
        "INSERT INTO subscriptions(account,plan,promo_code,percent,since) VALUES (?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET plan=excluded.plan,promo_code=excluded.promo_code,percent=excluded.percent,since=excluded.since",
      ).run(
        account,
        plan,
        row?.code ?? "",
        row?.percent ?? 0,
        new Date().toISOString(),
      );
      return quote;
    });
  }

  /** Codes diffusés à ce compte : publiés, actifs, valides et pas encore utilisés par lui. */
  function published(account: Pick<Account, "id" | "email">) {
    if (accounts.isTeam(account)) return [];
    const email = account.email.toLowerCase();
    return db
      .prepare(
        `SELECT ${columns} FROM promo_codes WHERE published_at IS NOT NULL AND active=1`,
      )
      .all<PromoRow>()
      .filter(
        (row) =>
          !expired(row) &&
          (row.audience === "all" ||
            (row.audience === "user" && row.recipient === email)) &&
          !used(row.id, email) &&
          !(row.max_uses && uses(row.id) >= row.max_uses),
      );
  }
  const shownAt = (row: PromoRow) => row.display_at || row.published_at!;
  const open = (plan: Plan) =>
    plan === "gratuit" || checkout
      ? plan
      : fail(
          "Les offres payantes ne sont pas encore ouvertes. Votre compte reste sur l’offre gratuite.",
          "plan",
          409,
        );

  return {
    checkout,
    plan: (account: string) => subscription(account).plan,
    /** Rencontres et les services sur abonnement : Anivaya+ ou Famille. */
    paid: (account: string) => isPaidPlan(subscription(account).plan),

    /** Prix affiché pendant la saisie (inscription ou changement d’offre). */
    quote(data: Input, email?: string): OfferQuote {
      return check(data.plan, data.promoCode, email ?? data.email).quote;
    },

    /** Inscription : l’offre et le code sont vérifiés avant la création du compte. */
    checkSignup(data: Input) {
      const plan = data.plan === undefined ? "gratuit" : data.plan;
      return open(check(plan, data.promoCode, data.email).quote.plan);
    },
    /** Inscription : enregistre l’offre choisie une fois le compte créé. */
    signup(account: string, email: string, plan: Plan, code: unknown) {
      if (plan === "gratuit") return plan;
      try {
        activate(account, email, plan, code);
        return plan;
      } catch (error) {
        // Le code vient d’être épuisé par une autre inscription : le compte reste gratuit.
        if (error instanceof ApiError) return "gratuit" as Plan;
        throw error;
      }
    },

    /** Abonnement du compte, avec la date du prochain code programmé pour lui. */
    view(account: Pick<Account, "id" | "email">): Subscription {
      const current = subscription(account.id);
      const price = plans[current.plan].price;
      const now = Date.now();
      const next = published(account)
        .map(shownAt)
        .filter((date) => new Date(date).getTime() > now)
        .sort()[0];
      return {
        plan: current.plan,
        price,
        total: discounted(price, current.percent),
        promo: current.promo_code
          ? { code: current.promo_code, percent: current.percent }
          : null,
        since: current.since,
        nextPromotionAt: next ?? null,
        checkout,
      };
    },

    /** Passage à une offre supérieure ; les services déjà acquis sont conservés. */
    upgrade(account: Pick<Account, "id" | "email">, data: Input) {
      if (!isPlan(data.plan))
        return fail("Choisissez une offre valide.", "plan");
      if (planRank[data.plan] <= planRank[subscription(account.id).plan])
        return fail(
          "Choisissez une offre supérieure à votre abonnement actuel.",
          "plan",
          409,
        );
      activate(account.id, account.email, open(data.plan), data.promoCode);
      return this.view(account);
    },

    /**
     * Résiliation : le compte repasse aussitôt à l’offre gratuite (aucune période payée
     * à terminer, le paiement étant simulé). Un code déjà utilisé reste compté.
     */
    cancel(account: Pick<Account, "id" | "email">) {
      if (subscription(account.id).plan === "gratuit")
        return fail("Vous n’avez pas d’abonnement payant à résilier.", "plan", 409);
      db.prepare(
        "INSERT INTO subscriptions(account,plan,promo_code,percent,since) VALUES (?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET plan=excluded.plan,promo_code=excluded.promo_code,percent=excluded.percent,since=excluded.since",
      ).run(account.id, "gratuit", "", 0, new Date().toISOString());
      return this.view(account);
    },

    /** Notifications des codes visibles par ce compte à cet instant. */
    notices(account: Pick<Account, "id" | "email">): PromoNotice[] {
      const now = Date.now();
      return published(account)
        .filter((row) => new Date(shownAt(row)).getTime() <= now)
        .map((row) => ({
          id: "promo-" + row.id,
          category: "account",
          title: "Un code promo pour vous",
          text: `${row.code} : −${row.percent} % à chaque renouvellement. Une utilisation par utilisateur.`,
          href: "#abonnement/?code=" + encodeURIComponent(row.code),
          action: "Voir les offres",
          date: shownAt(row),
        }));
    },

    /** Un compte de démonstration retrouve son offre de départ et peut réutiliser les codes. */
    resetDemo(account: Pick<Account, "id" | "email">) {
      db.prepare("DELETE FROM subscriptions WHERE account=?").run(account.id);
      db.prepare("DELETE FROM promo_redemptions WHERE identity=?").run(
        identity(account.email),
      );
    },
    /** Le compte disparaît : son offre aussi. Les utilisations restent comptées, sans adresse lisible. */
    removeAccount(account: string) {
      db.prepare("DELETE FROM subscriptions WHERE account=?").run(account);
    },

    // --- Administration ------------------------------------------------------
    list(): Promotion[] {
      return db
        .prepare(`SELECT ${columns} FROM promo_codes ORDER BY created_at,rowid`)
        .all<PromoRow>()
        .map(toPromotion);
    },
    /** Crée un code, ou modifie celui dont l’identifiant est donné. */
    save(data: Input, id?: string): Promotion {
      const code =
        typeof data.code === "string" ? data.code.trim().toUpperCase() : "";
      if (!promoCodePattern.test(code))
        return fail(
          "Le code doit contenir 3 à 32 lettres, chiffres, tirets ou underscores.",
          "code",
        );
      const percent = data.percent;
      if (
        typeof percent !== "number" ||
        !Number.isInteger(percent) ||
        percent < promoLimits.percentMin ||
        percent > promoLimits.percentMax
      )
        return fail(
          "Choisissez une réduction entière entre 1 et 100 %.",
          "percent",
        );
      const expires = data.expires ?? "";
      if (
        typeof expires !== "string" ||
        (expires &&
          (!/^\d{4}-\d{2}-\d{2}$/.test(expires) ||
            Number.isNaN(new Date(expires + "T12:00:00Z").getTime())))
      )
        return fail("Date invalide.", "expires");
      if (data.active !== undefined && typeof data.active !== "boolean")
        return fail("Indiquez si le code est actif.", "active");
      const active = data.active !== false;
      const existing = id ? byId(id) : undefined;
      const same = byCode(code);
      if (same && same.id !== existing?.id)
        return fail("Ce code existe déjà.", "code", 409);
      if (existing)
        db.prepare(
          "UPDATE promo_codes SET code=?,percent=?,active=?,expires=? WHERE id=?",
        ).run(code, percent, Number(active), expires, existing.id);
      else
        db.prepare(
          "INSERT INTO promo_codes(id,code,percent,active,expires,created_at) VALUES (?,?,?,?,?,?)",
        ).run(
          (id = randomUUID()),
          code,
          percent,
          Number(active),
          expires,
          new Date().toISOString(),
        );
      return toPromotion(byId(existing?.id ?? id!));
    },
    /** Supprime un code ; les réductions déjà accordées aux abonnements restent acquises. */
    remove(id: string) {
      const row = byId(id);
      transaction(db, () => {
        db.prepare("DELETE FROM promo_redemptions WHERE promo=?").run(row.id);
        db.prepare("DELETE FROM promo_codes WHERE id=?").run(row.id);
      });
    },
    /** Diffuse un code dans les notifications : à tous les particuliers ou à une adresse, tout de suite ou plus tard. */
    publish(id: string, data: Input): Promotion {
      const row = byId(id);
      if (!row.active)
        return fail("Activez le code avant de le partager.", undefined, 409);
      if (data.audience !== "all" && data.audience !== "user")
        return fail("Choisissez les destinataires.", "audience");
      let recipient = "";
      if (data.audience === "user") {
        recipient =
          typeof data.recipient === "string"
            ? data.recipient.trim().toLowerCase()
            : "";
        if (!isEmail(recipient))
          return fail("Saisissez une adresse e-mail valide.", "recipient");
        const account = accounts.byEmail(recipient);
        if (!account || accounts.isTeam(account))
          return fail(
            "Aucun utilisateur ne correspond à cette adresse e-mail.",
            "recipient",
            404,
          );
      }
      const maxUses = data.maxUses ?? null;
      if (
        maxUses !== null &&
        (typeof maxUses !== "number" ||
          !Number.isInteger(maxUses) ||
          maxUses < 1)
      )
        return fail("La limite doit être un nombre entier positif.", "maxUses");
      let displayAt: string | null = null;
      if (data.displayAt !== undefined) {
        const date =
          typeof data.displayAt === "string" ? new Date(data.displayAt) : null;
        if (
          !date ||
          !Number.isFinite(date.getTime()) ||
          date.getTime() <= Date.now()
        )
          return fail("Choisissez une date et une heure futures.", "displayAt");
        // Dernier jour d’utilisation compris, quel que soit le fuseau du navigateur.
        if (row.expires && date.toISOString().slice(0, 10) > row.expires)
          return fail(
            "L’affichage doit être programmé avant la fin de validité du code.",
            "displayAt",
          );
        displayAt = date.toISOString();
      }
      db.prepare(
        "UPDATE promo_codes SET audience=?,recipient=?,max_uses=?,display_at=?,published_at=? WHERE id=?",
      ).run(
        data.audience,
        recipient,
        maxUses,
        displayAt,
        new Date().toISOString(),
        row.id,
      );
      return toPromotion(byId(row.id));
    },
  };
}
export type OfferService = ReturnType<typeof offerService>;
