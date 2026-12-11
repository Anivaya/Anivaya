import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { openDatabase } from "../database/connection.ts";
import { createApi } from "../api/app.ts";
import { demoCredentials } from "./demo-credentials.ts";
import type { AuthUser } from "../../shared/account.ts";
import type { Dashboard } from "../../shared/models.ts";
import type {
  OfferQuote,
  Promotion,
  Subscription,
} from "../../shared/offers.ts";
import type { PublicSettings } from "../../shared/public-settings.ts";

async function start(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), "anivaya-offers-"));
  const db = openDatabase(join(directory, "central.sqlite"));
  const server = createApi(db, {
    userDatabaseDirectory: join(directory, "accounts"),
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const request = (
    route: string,
    method = "GET",
    body?: unknown,
    cookie = "",
  ) =>
    fetch(base + route, {
      method,
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  async function call<T = unknown>(
    route: string,
    cookie: string,
    method = "GET",
    body?: unknown,
    status?: number,
  ): Promise<T> {
    const response = await request(route, method, body, cookie);
    const payload = response.status === 204 ? null : await response.json();
    assert.equal(
      response.status,
      status ?? (response.status === 204 ? 204 : 200),
      JSON.stringify(payload),
    );
    return payload as T;
  }
  const login = async (email: string) => {
    const response = await request("/auth/login", "POST", {
      email,
      password: demoCredentials.password,
    });
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie")!.split(";")[0];
  };
  return { db, request, call, login };
}
const registration = {
  name: "Nina Test",
  email: "nina@example.test",
  postalCode: "69001",
  password: "Motdepasse!2026",
  confirmPassword: "Motdepasse!2026",
};
const promoNotices = (dashboard: Dashboard) =>
  dashboard.notifications.filter((n) => n.id.startsWith("promo-"));

test("Offres : niveaux des comptes, Rencontres payantes, codes promo et diffusion", async (t) => {
  const { request, call, login } = await start(t);
  const session = (cookie: string) => call<AuthUser>("/auth/session", cookie);
  const error = async (
    route: string,
    cookie: string,
    method: string,
    body: unknown,
    status: number,
  ) =>
    (await call<{ error: string }>(route, cookie, method, body, status)).error;

  // Un compte de test par offre ; les deux nouveaux ont leur identité et un espace d’exemple.
  const plus = await login("test@gmail.com");
  let free = await login("gratuit@anivaya.test");
  const family = await login("famille@anivaya.test");
  const admin = await login("admin@anivaya.fr");
  assert.equal((await session(plus)).plan, "plus");
  const julie = await session(free);
  assert.deepEqual(
    [julie.plan, julie.profile.name, julie.demo],
    ["gratuit", "Julie Petit", true],
  );
  const thomas = await session(family);
  assert.deepEqual(
    [thomas.plan, thomas.profile.name],
    ["famille", "Thomas Bernard"],
  );
  assert.ok((await call<Dashboard>("/dashboard", free)).animals.length > 0);
  assert.equal(
    (await call<PublicSettings>("/public/settings", "")).checkout,
    true,
  );

  // Rencontres : réservé aux offres payantes, en lecture comme en écriture.
  assert.equal(
    await error("/meetings", free, "GET", undefined, 403),
    "Rencontres est réservé aux offres Anivaya+ et Famille.",
  );
  await error("/meetings/favorites/sample-1", free, "PUT", {}, 403);
  await call("/meetings", plus);
  await call("/meetings", family);

  // Abonnement et prix.
  let mine = await call<Subscription>("/offers", free);
  assert.deepEqual(
    [mine.plan, mine.price, mine.total, mine.promo, mine.nextPromotionAt],
    ["gratuit", 0, 0, null, null],
  );
  assert.equal((await request("/offers")).status, 401);
  const quote = (body: unknown, cookie = "", status?: number) =>
    call<OfferQuote & { error?: string }>(
      "/offers/quote",
      cookie,
      "POST",
      body,
      status,
    );
  assert.deepEqual(await quote({ plan: "famille" }), {
    plan: "famille",
    price: 9.99,
    total: 9.99,
    promo: null,
  });
  assert.deepEqual(await quote({ plan: "plus", promoCode: " bienvenue10 " }), {
    plan: "plus",
    price: 5.99,
    total: 5.39,
    promo: { code: "BIENVENUE10", percent: 10 },
  });
  assert.equal(
    (await quote({ plan: "plus", promoCode: "INCONNU" }, "", 400)).error,
    "Ce code est invalide, désactivé ou expiré.",
  );
  assert.equal(
    (await quote({ plan: "gratuit", promoCode: "BIENVENUE10" }, "", 400)).error,
    "Les codes promotionnels sont réservés aux offres payantes.",
  );
  assert.equal(
    (await quote({ plan: "premium" }, "", 400)).error,
    "Choisissez une offre valide.",
  );

  // Codes promo : réservés au rôle Administrateur.
  for (const cookie of [plus, free])
    assert.equal(
      await error("/promotions", cookie, "GET", undefined, 403),
      "Cet espace est réservé à l’équipe Anivaya.",
    );
  await error(
    "/promotions",
    plus,
    "POST",
    { code: "PIRATE", percent: 50 },
    403,
  );
  assert.equal((await request("/promotions")).status, 401);
  let codes = await call<Promotion[]>("/promotions", admin);
  assert.deepEqual(
    codes.map((c) => [
      c.code,
      c.percent,
      c.active,
      c.expires,
      c.audience,
      c.uses,
    ]),
    [
      ["BIENVENUE10", 10, true, "", "", 0],
      ["ANIVAYA20", 20, true, "", "", 0],
    ],
  );

  // Création et modification, avec leurs contrôles.
  for (const [body, message] of [
    [
      { code: "AB", percent: 10 },
      "Le code doit contenir 3 à 32 lettres, chiffres, tirets ou underscores.",
    ],
    [
      { code: "ÉTÉ 2027", percent: 10 },
      "Le code doit contenir 3 à 32 lettres, chiffres, tirets ou underscores.",
    ],
    [
      { code: "ETE27", percent: 0 },
      "Choisissez une réduction entière entre 1 et 100 %.",
    ],
    [
      { code: "ETE27", percent: 12.5 },
      "Choisissez une réduction entière entre 1 et 100 %.",
    ],
    [
      { code: "ETE27", percent: 101 },
      "Choisissez une réduction entière entre 1 et 100 %.",
    ],
    [{ code: "ETE27", percent: 15, expires: "31/12/2027" }, "Date invalide."],
  ] as const)
    assert.equal(await error("/promotions", admin, "POST", body, 400), message);
  assert.equal(
    await error(
      "/promotions",
      admin,
      "POST",
      { code: "anivaya20", percent: 5 },
      409,
    ),
    "Ce code existe déjà.",
  );
  const far = "2099-12-31";
  const summer = await call<Promotion>(
    "/promotions",
    admin,
    "POST",
    { code: "ete27", percent: 100, active: false, expires: far },
    201,
  );
  assert.deepEqual(
    [
      summer.code,
      summer.percent,
      summer.active,
      summer.expires,
      summer.publishedAt,
    ],
    ["ETE27", 100, false, far, null],
  );
  await error(
    "/promotions/inconnu",
    admin,
    "PUT",
    { code: "XYZ", percent: 5 },
    404,
  );
  assert.equal(
    await error(
      `/promotions/${summer.id}`,
      admin,
      "PUT",
      { code: "BIENVENUE10", percent: 5 },
      409,
    ),
    "Ce code existe déjà.",
  );
  // Un code désactivé n’est ni utilisable ni partageable.
  await quote({ plan: "plus", promoCode: "ETE27" }, "", 400);
  assert.equal(
    await error(
      `/promotions/${summer.id}/share`,
      admin,
      "POST",
      { audience: "all", maxUses: null },
      409,
    ),
    "Activez le code avant de le partager.",
  );
  const edited = await call<Promotion>(
    `/promotions/${summer.id}`,
    admin,
    "PUT",
    {
      code: "ETE27",
      percent: 50,
      active: true,
      expires: far,
    },
  );
  assert.deepEqual(
    [edited.id, edited.percent, edited.active],
    [summer.id, 50, true],
  );
  assert.equal((await quote({ plan: "famille", promoCode: "ETE27" })).total, 5);

  // Diffusion : destinataire, limite et date contrôlés.
  const share = (id: string, body: unknown, status?: number) =>
    call<Promotion & { error?: string }>(
      `/promotions/${id}/share`,
      admin,
      "POST",
      body,
      status,
    );
  for (const [body, status, message] of [
    [{ audience: "tous" }, 400, "Choisissez les destinataires."],
    [
      { audience: "user", recipient: "julie" },
      400,
      "Saisissez une adresse e-mail valide.",
    ],
    [
      { audience: "user", recipient: "personne@example.test" },
      404,
      "Aucun utilisateur ne correspond à cette adresse e-mail.",
    ],
    [
      { audience: "user", recipient: "admin@anivaya.fr" },
      404,
      "Aucun utilisateur ne correspond à cette adresse e-mail.",
    ],
    [
      { audience: "all", maxUses: 0 },
      400,
      "La limite doit être un nombre entier positif.",
    ],
    [
      { audience: "all", maxUses: 1.5 },
      400,
      "La limite doit être un nombre entier positif.",
    ],
    [
      { audience: "all", displayAt: "2020-01-01T10:00:00.000Z" },
      400,
      "Choisissez une date et une heure futures.",
    ],
    [
      { audience: "all", displayAt: "demain" },
      400,
      "Choisissez une date et une heure futures.",
    ],
    [
      { audience: "all", displayAt: "2100-01-02T10:00:00.000Z" },
      400,
      "L’affichage doit être programmé avant la fin de validité du code.",
    ],
  ] as const)
    assert.equal((await share(summer.id, body, status)).error, message);
  await share("inconnu", { audience: "all" }, 404);

  // À une seule adresse : la notification n’arrive que chez elle, une seule fois.
  assert.equal(
    promoNotices(await call<Dashboard>("/dashboard", free)).length,
    0,
  );
  const personal = await share(summer.id, {
    audience: "user",
    recipient: " Gratuit@Anivaya.test ",
    maxUses: 3,
  });
  assert.deepEqual(
    [
      personal.audience,
      personal.recipient,
      personal.maxUses,
      personal.displayAt,
    ],
    ["user", "gratuit@anivaya.test", 3, null],
  );
  assert.ok(personal.publishedAt);
  for (let visit = 0; visit < 2; visit++) {
    const notices = promoNotices(await call<Dashboard>("/dashboard", free));
    assert.deepEqual(
      notices.map((n) => [
        n.id,
        n.category,
        n.title,
        n.text,
        n.href,
        n.action,
        n.read,
      ]),
      [
        [
          "promo-" + summer.id,
          "account",
          "Un code promo pour vous",
          "ETE27 : −50 % à chaque renouvellement. Une utilisation par utilisateur.",
          "#abonnement/?code=ETE27",
          "Voir les offres",
          false,
        ],
      ],
    );
  }
  for (const cookie of [plus, family, admin])
    assert.equal(
      promoNotices(await call<Dashboard>("/dashboard", cookie)).length,
      0,
    );
  // Réservé : un autre compte ne peut pas s’en servir.
  assert.equal(
    (await quote({ plan: "famille", promoCode: "ETE27" }, plus, 400)).error,
    "Ce code est réservé à un autre utilisateur.",
  );
  assert.equal(
    (await quote({ plan: "famille", promoCode: "ETE27" }, "", 400)).error,
    "Renseignez votre adresse e-mail pour vérifier ce code.",
  );
  assert.equal(
    (await quote({ plan: "plus", promoCode: "ETE27" }, free)).total,
    3,
  );

  // Programmé : invisible avant la date, que l’espace connaît pour se recharger.
  const welcome = codes.find((c) => c.code === "BIENVENUE10")!;
  const later = new Date(Date.now() + 3600_000).toISOString();
  const scheduled = await share(welcome.id, {
    audience: "all",
    displayAt: later,
    maxUses: null,
  });
  assert.deepEqual(
    [scheduled.audience, scheduled.displayAt, scheduled.maxUses],
    ["all", later, null],
  );
  assert.equal(
    promoNotices(await call<Dashboard>("/dashboard", plus)).length,
    0,
  );
  assert.equal(
    (await call<Subscription>("/offers", plus)).nextPromotionAt,
    later,
  );
  assert.equal(
    (await call<Subscription>("/offers", admin)).nextPromotionAt,
    null,
  );
  // Rediffusé tout de suite, à tous les particuliers : l’équipe n’est pas destinataire.
  await share(welcome.id, { audience: "all", maxUses: null });
  assert.equal(
    promoNotices(await call<Dashboard>("/dashboard", plus)).length,
    1,
  );
  assert.equal(
    promoNotices(await call<Dashboard>("/dashboard", free)).length,
    2,
  );
  assert.equal(
    promoNotices(await call<Dashboard>("/dashboard", admin)).length,
    0,
  );
  assert.equal(
    (await call<Subscription>("/offers", plus)).nextPromotionAt,
    null,
  );

  // Passage à une offre supérieure, avec le code reçu.
  assert.equal(
    await error("/offers/upgrade", free, "POST", { plan: "gratuit" }, 409),
    "Choisissez une offre supérieure à votre abonnement actuel.",
  );
  await error(
    "/offers/upgrade",
    free,
    "POST",
    { plan: "plus", promoCode: "FAUX" },
    400,
  );
  assert.equal((await session(free)).plan, "gratuit");
  mine = await call<Subscription>("/offers/upgrade", free, "POST", {
    plan: "plus",
    promoCode: "ete27",
  });
  assert.deepEqual(
    [mine.plan, mine.price, mine.total, mine.promo],
    ["plus", 5.99, 3, { code: "ETE27", percent: 50 }],
  );
  assert.ok(mine.since);
  assert.equal((await session(free)).plan, "plus");
  await call("/meetings", free);
  // Une utilisation par utilisateur : le code disparaît des notifications et ne resert pas.
  assert.deepEqual(
    promoNotices(await call<Dashboard>("/dashboard", free)).map((n) => n.id),
    ["promo-" + welcome.id],
  );
  assert.equal(
    await error(
      "/offers/upgrade",
      free,
      "POST",
      { plan: "famille", promoCode: "ETE27" },
      400,
    ),
    "Vous avez déjà utilisé ce code. Une utilisation par utilisateur.",
  );
  assert.equal(
    await error("/offers/upgrade", free, "POST", { plan: "plus" }, 409),
    "Choisissez une offre supérieure à votre abonnement actuel.",
  );
  await error("/offers/upgrade", family, "POST", { plan: "famille" }, 409);
  codes = await call<Promotion[]>("/promotions", admin);
  assert.equal(codes.find((c) => c.id === summer.id)!.uses, 1);

  // Limite globale : une seule utilisation, ensuite le code est épuisé.
  const flash = await call<Promotion>(
    "/promotions",
    admin,
    "POST",
    { code: "FLASH", percent: 30, expires: "" },
    201,
  );
  await share(flash.id, { audience: "all", maxUses: 1 });
  const upgraded = await call<Subscription>("/offers/upgrade", plus, "POST", {
    plan: "famille",
    promoCode: "FLASH",
  });
  assert.deepEqual([upgraded.plan, upgraded.total], ["famille", 6.99]);
  assert.equal(
    (await quote({ plan: "famille", promoCode: "FLASH" }, free, 400)).error,
    "La limite d’utilisation de ce code est atteinte.",
  );
  assert.ok(
    !promoNotices(await call<Dashboard>("/dashboard", free)).some(
      (n) => n.id === "promo-" + flash.id,
    ),
  );

  // Inscription : l’offre et le code sont vérifiés avant la création du compte.
  for (const [extra, field] of [
    [{ plan: "premium" }, "plan"],
    [{ plan: "plus", promoCode: "FLASH" }, "promoCode"],
    [{ plan: "gratuit", promoCode: "ANIVAYA20" }, "promoCode"],
  ] as const) {
    const refused = await request("/auth/register", "POST", {
      ...registration,
      ...extra,
    });
    assert.equal(refused.status, 400);
    assert.equal(((await refused.json()) as { field: string }).field, field);
  }
  const created = await request("/auth/register", "POST", {
    ...registration,
    plan: "plus",
    promoCode: "anivaya20",
  });
  assert.equal(created.status, 201);
  const nina = created.headers.get("set-cookie")!.split(";")[0];
  assert.equal(((await created.json()) as AuthUser).plan, "plus");
  mine = await call<Subscription>("/offers", nina);
  assert.deepEqual(
    [mine.plan, mine.total, mine.promo],
    ["plus", 4.79, { code: "ANIVAYA20", percent: 20 }],
  );
  await call("/meetings", nina);
  // Sans offre choisie : compte gratuit, Rencontres fermé.
  const plain = await request("/auth/register", "POST", {
    ...registration,
    name: "Paul Test",
    email: "paul@example.test",
  });
  assert.equal(plain.status, 201);
  const paul = plain.headers.get("set-cookie")!.split(";")[0];
  assert.equal(((await plain.json()) as AuthUser).plan, "gratuit");
  await call("/meetings", paul, "GET", undefined, 403);
  // Un nouveau particulier reçoit les codes diffusés à tous.
  assert.deepEqual(
    promoNotices(await call<Dashboard>("/dashboard", paul)).map((n) => n.id),
    ["promo-" + welcome.id],
  );

  // Suppression : la notification disparaît, la réduction déjà accordée reste acquise.
  await call(`/promotions/${summer.id}`, admin, "DELETE", undefined, 204);
  await call(`/promotions/${welcome.id}`, admin, "DELETE", undefined, 204);
  await call(`/promotions/${welcome.id}`, admin, "DELETE", undefined, 404);
  assert.equal(
    promoNotices(await call<Dashboard>("/dashboard", paul)).length,
    0,
  );
  mine = await call<Subscription>("/offers", free);
  assert.deepEqual(
    [mine.plan, mine.total, mine.promo],
    ["plus", 3, { code: "ETE27", percent: 50 }],
  );
  assert.deepEqual(
    (await call<Promotion[]>("/promotions", admin)).map((c) => c.code),
    ["ANIVAYA20", "FLASH"],
  );

  // Résiliation : retour immédiat à l’offre gratuite, Rencontres se referme.
  assert.equal((await session(family)).plan, "famille");
  const cancelled = await call<Subscription>("/offers/cancel", family, "POST");
  assert.equal(cancelled.plan, "gratuit");
  assert.equal(cancelled.total, 0);
  assert.equal((await session(family)).plan, "gratuit");
  await call("/meetings", family, "GET", undefined, 403);
  assert.equal(
    await error("/offers/cancel", family, "POST", undefined, 409),
    "Vous n’avez pas d’abonnement payant à résilier.",
  );
  // Un compte de démonstration retrouve son offre de départ à la connexion suivante.
  free = await login("gratuit@anivaya.test");
  assert.equal((await session(free)).plan, "gratuit");
  await call("/meetings", free, "GET", undefined, 403);
  // Un vrai compte garde la sienne.
  const again = await request("/auth/login", "POST", {
    email: registration.email,
    password: registration.password,
  });
  assert.equal(((await again.json()) as AuthUser).plan, "plus");
});

test("Offres : souscription fermée, tous les comptes restent gratuits", async (t) => {
  const previous = process.env.OFFERS_CHECKOUT;
  process.env.OFFERS_CHECKOUT = "closed";
  t.after(() => {
    if (previous === undefined) delete process.env.OFFERS_CHECKOUT;
    else process.env.OFFERS_CHECKOUT = previous;
  });
  const { request, call, login } = await start(t);
  assert.equal(
    (await call<PublicSettings>("/public/settings", "")).checkout,
    false,
  );
  const free = await login("gratuit@anivaya.test");
  assert.equal((await call<Subscription>("/offers", free)).checkout, false);
  assert.equal(
    (
      await call<{ error: string }>(
        "/offers/upgrade",
        free,
        "POST",
        { plan: "plus" },
        409,
      )
    ).error,
    "Les offres payantes ne sont pas encore ouvertes. Votre compte reste sur l’offre gratuite.",
  );
  const refused = await request("/auth/register", "POST", {
    ...registration,
    plan: "famille",
  });
  assert.equal(refused.status, 409);
  const created = await request("/auth/register", "POST", registration);
  assert.equal(created.status, 201);
  assert.equal(((await created.json()) as AuthUser).plan, "gratuit");
});
