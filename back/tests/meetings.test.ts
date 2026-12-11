import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { openDatabase } from "../database/connection.ts";
import { createApi } from "../api/app.ts";
import { demoCredentials } from "./demo-credentials.ts";
import type { Animal, Dashboard } from "../../shared/models.ts";
import type { MeetingData } from "../../shared/meetings.ts";
import type { SocialData } from "../../shared/social.ts";
import type { AdminRecord } from "../../shared/admin.ts";

test("Rencontres : annonces, coups de cœur, publication et contact par la messagerie", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "anivaya-meetings-"));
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
  const request = (route: string, method = "GET", body?: unknown, cookie = "") =>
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
  const first = await login("test@gmail.com");
  const second = await login("test2@gmail.com");
  const meetings = (cookie: string) => call<MeetingData>("/meetings", cookie);

  // Sans session, les annonces ne sont pas servies.
  assert.equal((await request("/meetings")).status, 401);

  // Exemples : vingt annonces, aucune au compte, aucune en coup de cœur.
  let view = await meetings(first);
  assert.equal(view.me, "demo");
  assert.equal(view.profiles.length, 20);
  assert.ok(view.profiles.every((p) => !p.mine && !p.favorite && p.photo));
  const oscar = view.profiles.find((p) => p.name === "Oscar")!;
  assert.deepEqual(
    [oscar.species, oscar.breed, oscar.sex, oscar.age, oscar.city, oscar.ownerName],
    ["Chien", "Golden retriever", "Mâle", 4, "Lyon", "Camille"],
  );
  assert.equal(oscar.loves.length, 3);
  assert.ok(oscar.intro && oscar.note && oscar.description);

  // Coups de cœur : propres à chaque compte.
  await call(`/meetings/favorites/${oscar.id}`, first, "PUT", { favorite: true });
  await call(`/meetings/favorites/${oscar.id}`, first, "PUT", { favorite: true });
  assert.ok((await meetings(first)).profiles.find((p) => p.id === oscar.id)!.favorite);
  assert.ok(!(await meetings(second)).profiles.find((p) => p.id === oscar.id)!.favorite);
  await call(`/meetings/favorites/${oscar.id}`, first, "PUT", { favorite: "oui" }, 400);
  await call("/meetings/favorites/inconnue", first, "PUT", { favorite: true }, 404);
  await call(`/meetings/favorites/${oscar.id}`, first, "PUT", { favorite: false });
  assert.ok(!(await meetings(first)).profiles.find((p) => p.id === oscar.id)!.favorite);

  // Contact : une discussion privée de la messagerie, retrouvée à chaque demande.
  const { thread } = await call<{ thread: string }>(
    `/meetings/profiles/${oscar.id}/contact`,
    first,
    "POST",
    {},
  );
  assert.equal(
    (await call<{ thread: string }>(`/meetings/profiles/${oscar.id}/contact`, first, "POST", {})).thread,
    thread,
  );
  await call(`/social/threads/${thread}/messages`, first, "POST", {
    text: "Bonjour, Oscar est-il disponible ?",
  });
  let social = await call<SocialData>("/social", first);
  const discussion = social.threads.find((x) => x.id === thread)!;
  assert.equal(discussion.kind, "direct");
  assert.deepEqual([...discussion.members].sort(), ["demo", oscar.owner].sort());
  assert.equal(discussion.messages.at(-1)!.text, "Bonjour, Oscar est-il disponible ?");
  assert.equal(social.people.find((p) => p.id === oscar.owner)!.name, "Camille");
  await call("/meetings/profiles/inconnue/contact", first, "POST", {}, 404);

  // Publication : un animal de son espace, non stérilisé, de sexe et de race connus.
  const incomplete = await call<Animal>(
    "/animals",
    second,
    "POST",
    { name: "Sans race", species: "Chien" },
    201,
  );
  const input = {
    city: "Lyon",
    traits: ["Douce", "Joueuse"],
    intro: "Toujours prête pour une balade.",
    loves: ["Les balades", "Les jeux d’eau"],
    description: "Projet de portée au printemps, avec un mâle de la même race.",
    note: "Échangeons d’abord entre propriétaires.",
  };
  await call(`/meetings/animals/${incomplete.id}`, second, "PUT", input, 409);
  const pet = await call<Animal>(
    "/animals",
    second,
    "POST",
    { name: "Vega", species: "Chien", breed: "Beagle", sex: "Femelle", dob: "2022-01-15", neutered: "Non" },
    201,
  );
  await call(`/meetings/animals/${pet.id}`, second, "PUT", { ...input, city: "" }, 400);
  await call(`/meetings/animals/${pet.id}`, second, "PUT", { ...input, traits: ["a", "b", "c", "d"] }, 400);
  await call("/meetings/animals/inconnu", second, "PUT", input, 404);
  // Un animal d’un autre espace n’est pas publiable depuis ce compte.
  await call(`/meetings/animals/${pet.id}`, first, "PUT", input, 404);
  const published = await call<{ id: string }>(`/meetings/animals/${pet.id}`, second, "PUT", input);
  // Mise à jour : la même annonce.
  assert.equal(
    (await call<{ id: string }>(`/meetings/animals/${pet.id}`, second, "PUT", { ...input, city: "Villeurbanne" })).id,
    published.id,
  );
  view = await meetings(second);
  assert.equal(view.profiles.length, 21);
  const own = view.profiles[0];
  assert.deepEqual(
    [own.id, own.mine, own.animal, own.name, own.breed, own.sex, own.city, own.photo],
    [published.id, true, pet.id, "Vega", "Beagle", "Femelle", "Villeurbanne", null],
  );
  assert.ok(typeof own.age === "number" && own.age >= 4);
  assert.deepEqual(own.traits, ["Douce", "Joueuse"]);
  // Sa propre annonce : ni coup de cœur ni discussion avec soi-même.
  await call(`/meetings/favorites/${published.id}`, second, "PUT", { favorite: true }, 409);
  await call(`/meetings/profiles/${published.id}/contact`, second, "POST", {}, 409);

  // L’autre compte la voit, sans l’identifiant de l’animal, et peut écrire à son propriétaire.
  view = await meetings(first);
  const seen = view.profiles.find((p) => p.id === published.id)!;
  assert.deepEqual([seen.mine, seen.animal, seen.owner, seen.ownerName], [false, "", "demo-2", "test2"]);
  await call(`/meetings/favorites/${published.id}`, first, "PUT", { favorite: true });
  const real = await call<{ thread: string }>(`/meetings/profiles/${published.id}/contact`, first, "POST", {});
  await call(`/social/threads/${real.thread}/messages`, first, "POST", { text: "Bonjour, parlons de Vega." });
  social = await call<SocialData>("/social", second);
  const received = social.threads.find((x) => x.id === real.thread)!;
  assert.ok(received.unread >= 1);
  assert.equal(received.messages.at(-1)!.text, "Bonjour, parlons de Vega.");
  assert.ok(
    (await call<Dashboard>("/dashboard", second)).notifications.some(
      (n) => n.href === `#communautes/messagerie/${real.thread}`,
    ),
  );

  // Blocage : l’annonce et le contact disparaissent des deux côtés.
  await call("/social/blocks/demo", second, "PUT", { blocked: true });
  assert.ok(!(await meetings(first)).profiles.some((p) => p.id === published.id));
  await call(`/meetings/profiles/${published.id}/contact`, first, "POST", {}, 404);
  await call("/social/blocks/demo", second, "PUT", { blocked: false });
  assert.ok((await meetings(first)).profiles.find((p) => p.id === published.id)!.favorite);

  // L’annonce suit le profil de l’animal, et disparaît s’il est stérilisé.
  await call(`/animals/${pet.id}`, second, "PATCH", { name: "Véga" });
  assert.equal((await meetings(first)).profiles.find((p) => p.id === published.id)!.name, "Véga");
  const exported = await call<{
    data: { meetings: { profiles: { name: string }[]; favorites: unknown[] } };
  }>("/export?categories=social", second);
  assert.deepEqual(exported.data.meetings.profiles.map((p) => p.name), ["Véga"]);
  assert.equal(
    (await call<{ data: { meetings: { favorites: unknown[] } } }>("/export?categories=social", first)).data
      .meetings.favorites.length,
    1,
  );
  await call(`/animals/${pet.id}`, second, "PATCH", { neutered: "Oui" });
  assert.ok(!(await meetings(first)).profiles.some((p) => p.id === published.id));
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM meeting_favorites WHERE profile=?").get<{ n: number }>(published.id)!.n,
    0,
  );

  // Retrait volontaire, suppression de l’animal, puis du compte.
  await call(`/animals/${pet.id}`, second, "PATCH", { neutered: "Non" });
  await call(`/meetings/animals/${pet.id}`, second, "PUT", input);
  await call(`/meetings/animals/${pet.id}`, second, "DELETE");
  await call(`/meetings/animals/${pet.id}`, second, "DELETE", undefined, 404);
  await call(`/meetings/animals/${pet.id}`, second, "PUT", input);
  await call(`/animals/${pet.id}`, second, "DELETE");
  assert.equal((await meetings(second)).profiles.length, 20);
  const other = await call<Animal>(
    "/animals",
    second,
    "POST",
    { name: "Orion", species: "Chat", breed: "Siamois", sex: "Mâle" },
    201,
  );
  await call(`/meetings/animals/${other.id}`, second, "PUT", input);
  await call(`/meetings/favorites/${oscar.id}`, second, "PUT", { favorite: true });
  assert.equal((await meetings(first)).profiles.length, 21);

  // Signalement : motif connu, pas sa propre annonce, une seule fois par compte.
  const listed = (await meetings(first)).profiles.find((p) => p.owner === "demo-2")!;
  const reportRoute = `/meetings/profiles/${listed.id}/report`;
  await call(reportRoute, "", "POST", { reason: "Autre" }, 401);
  await call(reportRoute, first, "POST", { reason: "Motif inventé" }, 400);
  await call(reportRoute, second, "POST", { reason: "Autre" }, 409);
  await call("/meetings/profiles/inconnue/report", first, "POST", { reason: "Autre" }, 404);
  await call(reportRoute, first, "POST", { reason: "Contenu inapproprié" });
  await call(reportRoute, first, "POST", { reason: "Autre" }, 409);
  // Modération : le dossier reprend l’annonce, et « Annonce retirée » la met hors ligne.
  const admin = await login("admin@anivaya.fr");
  const reportId =
    "social-report-" +
    db
      .prepare("SELECT id FROM social_reports WHERE type='meeting' AND target=?")
      .get<{ id: string }>(listed.id)!.id;
  let report = await call<AdminRecord>(`/admin/reports/${reportId}`, admin);
  assert.deepEqual(
    [report.kind, report.account, report.target, report.listing, report.status],
    ["Annonce de rencontre", "demo", "demo-2", listed.id, "À traiter"],
  );
  assert.match(report.message!, /Motif : Contenu inapproprié/);
  assert.match(report.message!, /Annonce : Orion · Chat · Siamois · Mâle · Lyon/);
  assert.match(report.message!, /Caractère : Douce, Joueuse/);
  assert.ok(report.choices!.includes("Annonce retirée"));
  await call(`/admin/reports/${reportId}`, first, "GET", undefined, 403);
  report = await call<AdminRecord>(`/admin/reports/${reportId}/actions`, admin, "POST", {
    version: report.version,
    action: "decide",
    status: "Annonce retirée",
    note: "Annonce contraire aux règles.",
  });
  assert.equal(report.status, "Annonce retirée");
  assert.equal((await meetings(first)).profiles.length, 20);
  assert.ok(!(await meetings(second)).profiles.some((p) => p.mine));
  // Le propriétaire est prévenu dans son espace, avec un lien vers Rencontres.
  const withdrawn = (await call<Dashboard>("/dashboard", second)).notifications.find(
    (n) => n.id === "meeting-withdrawn-" + listed.id,
  )!;
  assert.deepEqual(
    [withdrawn.category, withdrawn.title, withdrawn.href, withdrawn.read],
    ["account", "L’annonce de Orion a été retirée", "#rencontres", false],
  );
  assert.ok(
    !(await call<Dashboard>("/dashboard", first)).notifications.some((n) => n.id === withdrawn.id),
  );
  // L’annonce n’existe plus : la décision n’est plus proposée et le signalement est soldé.
  assert.ok(
    !(await call<AdminRecord>(`/admin/reports/${reportId}`, admin)).choices!.includes("Annonce retirée"),
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM social_reports WHERE type='meeting'").get<{ n: number }>()!.n,
    0,
  );
  // Le propriétaire peut publier une annonce corrigée.
  await call(`/meetings/animals/${other.id}`, second, "PUT", input);
  assert.equal((await meetings(first)).profiles.length, 21);

  await call("/account", second, "DELETE", { confirmation: "SUPPRIMER" });
  assert.equal((await meetings(first)).profiles.length, 20);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM meeting_favorites WHERE person='demo-2'").get<{ n: number }>()!.n,
    0,
  );
});
