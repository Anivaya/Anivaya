import { createHash } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { openDatabase } from "../database/connection.ts";
import { createApi } from "../api/app.ts";
import { DEMO_PASSWORD } from "./demo-credentials.ts";
import type { AdminList, AdminRecord } from "../../shared/admin.ts";
import { mailDelivers } from "../api/mail.ts";
import type { AuthUser } from "../../shared/account.ts";
import type { Animal, EmergencySheet } from "../../shared/models.ts";

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

test("Envoi réel des e-mails : fournisseur configuré uniquement", () => {
  const keys = ["MAIL_PROVIDER", "SMTP_HOST", "RESEND_API_KEY", "MAIL_FROM", "ANIVAYA_TESTING_PREVIEW"] as const;
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  try {
    for (const k of keys) delete process.env[k];
    assert.equal(mailDelivers(), false, "boîte locale de développement");
    process.env.MAIL_FROM = "Anivaya <sender@anivaya.test>";
    process.env.SMTP_HOST = "smtp.test.invalid";
    assert.equal(mailDelivers(), true);
    process.env.MAIL_PROVIDER = "disabled";
    assert.equal(mailDelivers(), false);
    process.env.MAIL_PROVIDER = "resend";
    assert.equal(mailDelivers(), false, "clé Resend absente");
    process.env.RESEND_API_KEY = "re_test";
    assert.equal(mailDelivers(), true);
    delete process.env.MAIL_FROM;
    assert.equal(mailDelivers(), false, "expéditeur obligatoire pour un envoi réel");
  } finally {
    for (const k of keys) if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
  }
});

test("Administration : invitations, suppressions, fiches publiques, imports, sécurité et justificatifs", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "anivaya-admin-ext-")),
    db = openDatabase(join(directory, "central.sqlite")),
    server = createApi(db, {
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
  const req = (url: string, method = "GET", body?: unknown, cookie = "") =>
    fetch(base + url, {
      method,
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  async function json<T>(
    url: string,
    method = "GET",
    body?: unknown,
    cookie = "",
    status = 200,
  ): Promise<T> {
    const res = await req(url, method, body, cookie);
    const value = res.status === 204 ? undefined : await res.json();
    assert.equal(res.status, status, JSON.stringify(value));
    return value as T;
  }
  async function session(
    url: string,
    body: Record<string, unknown>,
    status = 200,
  ) {
    const res = await req(url, "POST", body);
    assert.equal(res.status, status, await res.clone().text());
    return {
      cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "",
      user: (await res.json()) as AuthUser,
    };
  }
  const login = (email: string) =>
    session("/auth/login", { email, password: DEMO_PASSWORD });
  const register = (email: string) =>
    session(
      "/auth/register",
      {
        email,
        name: email.split("@")[0],
        password: DEMO_PASSWORD,
        confirmPassword: DEMO_PASSWORD,
      },
      201,
    );
  const admin = await login("admin@anivaya.fr"),
    regular = await login("test@gmail.com");
  const list = (r: string, query = "", cookie = admin.cookie) =>
    json<AdminList>(`/admin/${r}${query}`, "GET", undefined, cookie);
  const act = (
    r: string,
    row: AdminRecord,
    action: string,
    data: Record<string, unknown> = {},
    status = 200,
    cookie = admin.cookie,
  ) =>
    json<AdminRecord>(
      `/admin/${r}/${row.id}/actions`,
      "POST",
      { version: row.version, action, note: "Motif de test", ...data },
      cookie,
      status,
    );

  await t.test("le jeu de démonstration est en place", async () => {
    const pros = await list("pros", "?pageSize=50");
    const tilleuls = pros.items.find((p) => p.id === "tilleuls")!;
    assert.equal(tilleuls.status, "Validé");
    assert.equal(tilleuls.level, "Dossier vérifié");
    assert.equal(
      pros.items.find((p) => p.id === "maison")!.level,
      "Pièces à compléter",
    );
    assert.ok((await list("reports")).total >= 3);
    assert.ok((await list("deletions", "?scope=pending")).total >= 1);
    assert.ok((await list("security", "?scope=pending")).total >= 1);
    assert.ok(
      (await list("team")).items.some(
        (m) => m.invitation && m.status === "Invité",
      ),
    );
    const resources = await json<{ guides: { id: string }[] }>(
      "/public/resources",
    );
    assert.ok(resources.guides.some((g) => g.id === "guide-relais"));
  });

  await t.test(
    "sans e-mail, le lien d’invitation est rendu une fois à l’administration",
    async () => {
      const previous = process.env.MAIL_PROVIDER;
      process.env.MAIL_PROVIDER = "disabled";
      try {
        const invitation = await json<AdminRecord>(
          "/admin/team",
          "POST",
          { email: "nomail@example.test", role: "Support" },
          admin.cookie,
          201,
        );
        const token = invitation.invitationLink?.match(/#invitation\/([a-f0-9]{64})$/)?.[1];
        assert.ok(token, "lien d’invitation attendu");
        assert.equal(invitation.accountExists, false);
        // Le lien seul permet de connaître l’adresse invitée et le rôle, avant connexion.
        const preview = await json<{ email: string; role: string }>(`/public/invitation/${token}`);
        assert.equal(preview.email, "nomail@example.test");
        assert.equal(preview.role, "Support");
        assert.equal((preview as { accountExists?: boolean }).accountExists, false);
        assert.equal((await req(`/public/invitation/${"0".repeat(64)}`)).status, 400);
        assert.equal((await req("/public/invitation/pas-un-jeton")).status, 400);
        assert.match(invitation.note ?? "", /transmis directement/);
        // La liste ne réexpose jamais le lien.
        assert.ok(!(await list("team")).items.some((m) => m.invitationLink));
        const renewed = await act("team", invitation, "renew");
        const renewedToken = renewed.invitationLink?.match(/#invitation\/([a-f0-9]{64})$/)?.[1];
        assert.ok(renewedToken && renewedToken !== token);
        const invitee = await register("nomail@example.test");
        assert.equal((await req("/account/invitation", "POST", { token }, invitee.cookie)).status, 400);
        const accepted = await req("/account/invitation", "POST", { token: renewedToken }, invitee.cookie);
        assert.equal(accepted.status, 200);
        assert.equal((await accepted.json() as AuthUser).adminRole, "Support");
      } finally {
        if (previous === undefined) delete process.env.MAIL_PROVIDER;
        else process.env.MAIL_PROVIDER = previous;
      }
    },
  );

  await t.test("un refus du fournisseur rend le lien manuel ; un renouvellement accepté ne l’expose plus", async t => {
    const saved = { MAIL_PROVIDER: process.env.MAIL_PROVIDER, RESEND_API_KEY: process.env.RESEND_API_KEY, MAIL_FROM: process.env.MAIL_FROM };
    Object.assign(process.env, { MAIL_PROVIDER: "resend", RESEND_API_KEY: "fixture-key", MAIL_FROM: "Anivaya <sender@anivaya.test>" });
    t.after(() => { for (const [key, value] of Object.entries(saved)) if (value === undefined) delete process.env[key]; else process.env[key] = value; });
    const originalFetch = globalThis.fetch;
    let calls = 0;
    t.mock.method(globalThis, "fetch", (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      if (String(input) === "https://api.resend.com/emails") {
        calls++;
        assert.ok(db.prepare("SELECT id FROM admin_invitations WHERE email=?").get("delivery@anivaya-courrier.fr"));
        return Promise.resolve(calls === 1 ? new Response("rejected", { status: 403 }) : Response.json({ id: "email-id" }));
      }
      assert.ok(String(input).startsWith(base));
      return originalFetch(input, init);
    });
    const invitation = await json<AdminRecord>("/admin/team", "POST", { email: "delivery@anivaya-courrier.fr", role: "Support" }, admin.cookie, 201);
    assert.match(invitation.invitationLink || "", /#invitation\/[a-f0-9]{64}$/);
    assert.match(invitation.note || "", /n’a pas été envoyé/);
    const renewed = await act("team", invitation, "renew");
    assert.equal(renewed.invitationLink, undefined);
    assert.match(renewed.note || "", /accepté/);
    assert.equal(calls, 2);
    const listed = (await list("team")).items.find(row => row.id === invitation.id)!;
    assert.equal(listed.invitationLink, undefined);
    assert.doesNotMatch(listed.note || "", /a été envoyé/);
    assert.equal((await req(`/admin/team/${renewed.id}/actions`, "POST", { action: "cancel", note: "Fin du test" }, admin.cookie)).status, 204);
  });

  await t.test(
    "inviter un compte existant conserve ses identifiants et son identité",
    async () => {
      const email = "existing-team@example.test";
      const existing = await register(email);
      const invitation = await json<AdminRecord>("/admin/team", "POST", { email, role: "Support" }, admin.cookie, 201);
      assert.equal(invitation.accountExists, true);
      const token = invitation.invitationLink!.split("#invitation/")[1];
      assert.equal((await json<{ accountExists: boolean }>(`/public/invitation/${token}`)).accountExists, true);
      const session = await login(email);
      assert.equal(session.user.id, existing.user.id, "l’invitation ne recrée pas le compte");
      assert.equal((await req("/account/invitation", "POST", { token }, regular.cookie)).status, 403);
      const accepted = await json<AuthUser>("/account/invitation", "POST", { token }, session.cookie);
      assert.equal(accepted.id, existing.user.id);
      assert.equal(accepted.adminRole, "Support");
      assert.equal((await login(email)).user.id, existing.user.id, "le mot de passe reste inchangé");
    },
  );

  await t.test(
    "un compte n’est supprimé définitivement qu’une fois suspendu",
    async () => {
      const person = await register("asupprimer@example.test");
      const find = async () =>
        (await list("users", "?pageSize=100")).items.find((u) => u.id === person.user.id);
      const active = (await find())!;
      // Actif : la suppression définitive est refusée.
      await act("users", active, "delete", {}, 409);
      const suspended = await act("users", active, "save", { status: "Suspendu" });
      assert.equal(suspended.status, "Suspendu");
      await act("users", suspended, "delete", {}, 204);
      assert.equal(await find(), undefined);
      // L’ancien compte ne peut plus se connecter.
      assert.equal(
        (await req("/auth/login", "POST", { email: "asupprimer@example.test", password: DEMO_PASSWORD })).status,
        401,
      );
    },
  );

  await t.test(
    "le mot de passe se change depuis le profil, sans e-mail",
    async () => {
      const person = await register("mdp-change@example.test");
      const other = await session("/auth/login", { email: "mdp-change@example.test", password: DEMO_PASSWORD });
      const change = (body: Record<string, string>) => req("/account/password", "POST", body, person.cookie);
      const next = "Nouveau-Mdp-2026!";
      assert.equal((await change({ password: "faible", confirmPassword: "faible" })).status, 400);
      assert.equal((await change({ password: next, confirmPassword: "autre" })).status, 400);
      assert.equal((await change({ password: DEMO_PASSWORD, confirmPassword: DEMO_PASSWORD })).status, 400, "identique à l’actuel");
      assert.equal((await change({ password: next, confirmPassword: next })).status, 204);
      // Sans session, le changement est impossible.
      assert.equal((await req("/account/password", "POST", { password: next, confirmPassword: next })).status, 401);
      // La session qui a changé le mot de passe reste ouverte, l’autre est fermée.
      assert.ok(await (await req("/auth/session", "GET", undefined, person.cookie)).json());
      assert.equal(await (await req("/auth/session", "GET", undefined, other.cookie)).json(), null);
      assert.equal((await req("/auth/login", "POST", { email: "mdp-change@example.test", password: DEMO_PASSWORD })).status, 401);
      assert.equal((await req("/auth/login", "POST", { email: "mdp-change@example.test", password: next })).status, 200);
      // Les comptes de démonstration gardent leur mot de passe affiché.
      assert.equal(
        (await req("/account/password", "POST", { password: next, confirmPassword: next }, regular.cookie)).status,
        409,
      );
    },
  );

  await t.test(
    "un membre suspendu de l’équipe peut être supprimé définitivement",
    async () => {
      const team = () => list("team", "?pageSize=100");
      const member = (await team()).items.find((m) => m.email === "nomail@example.test" && !m.invitation)!;
      assert.ok(member, "membre issu de l’invitation sans e-mail");
      await act("team", member, "delete", {}, 409);
      const suspended = await act("team", member, "save", { status: "Suspendu", role: member.role });
      assert.equal(suspended.status, "Suspendu");
      await act("team", suspended, "delete", {}, 204);
      assert.ok(!(await team()).items.some((m) => m.email === "nomail@example.test"));
      assert.ok(!(await list("users", "?pageSize=100")).items.some((u) => u.email === "nomail@example.test"));
    },
  );

  await t.test(
    "une invitation exige la confirmation du lien reçu",
    async () => {
      const invitation = await json<AdminRecord>(
        "/admin/team",
        "POST",
        { email: "invitee@example.test", role: "Modérateur" },
        admin.cookie,
        201,
      );
      assert.equal(invitation.status, "Invité");
      assert.equal(invitation.invitation, true);
      // Sans fournisseur d’e-mail (boîte locale des tests), le lien est aussi rendu à l’admin.
      assert.match(invitation.invitationLink ?? "", /#invitation\/[a-f0-9]{64}$/);
      await json(
        "/admin/team",
        "POST",
        { email: "invitee@example.test", role: "Support" },
        admin.cookie,
        409,
      );
      const renewed = await act("team", invitation, "renew");
      assert.ok(renewed.expiresAt! >= invitation.expiresAt!);
      const invitee = await register("invitee@example.test");
      assert.equal(invitee.user.adminRole, undefined);
      const token = "b".repeat(64);
      db.prepare("UPDATE admin_invitations SET token_hash=? WHERE email=?").run(createHash("sha256").update(token).digest("hex"), "invitee@example.test");
      const accepted = await req("/account/invitation", "POST", { token }, invitee.cookie);
      assert.equal(accepted.status, 200);
      invitee.cookie = accepted.headers.get("set-cookie")!.split(";")[0];
      assert.equal((await accepted.json() as AuthUser).adminRole, "Modérateur");
      const team = await list("team", "?pageSize=50");
      assert.ok(!team.items.some((m) => m.id === invitation.id));
      assert.equal(
        team.items.find((m) => m.id === invitee.user.id)!.role,
        "Modérateur",
      );
      const cancelled = await json<AdminRecord>(
        "/admin/team",
        "POST",
        { email: "later@example.test", role: "Support" },
        admin.cookie,
        201,
      );
      await json(
        `/admin/team/${cancelled.id}/actions`,
        "POST",
        { version: 1, action: "cancel", note: "Erreur d’adresse" },
        admin.cookie,
        204,
      );
    },
  );

  await t.test(
    "une demande de suppression est traitée par l’administration",
    async () => {
      const person = await register("leaving@example.test");
      await json(
        "/account/deletion-request",
        "POST",
        { message: "Je n’utilise plus le service." },
        person.cookie,
        201,
      );
      await json("/account/deletion-request", "POST", {}, person.cookie, 409);
      const request = (await list("deletions", "?scope=pending")).items.find(
        (d) => d.email === "leaving@example.test",
      )!;
      assert.equal(request.status, "À traiter");
      const done = await act("deletions", request, "delete");
      assert.equal(done.status, "Traitée");
      assert.equal(done.email, "");
      assert.equal(
        (await req("/dashboard", "GET", undefined, person.cookie)).status,
        401,
      );
      await session(
        "/auth/login",
        { email: "leaving@example.test", password: DEMO_PASSWORD },
        401,
      );
      const other = await register("staying@example.test");
      await json("/account/deletion-request", "POST", {}, other.cookie, 201);
      const second = (await list("deletions", "?scope=pending")).items.find(
        (d) => d.email === "staying@example.test",
      )!;
      assert.equal(
        (await act("deletions", second, "decline")).status,
        "Refusée",
      );
      assert.equal(
        (await req("/dashboard", "GET", undefined, other.cookie)).status,
        200,
      );
    },
  );

  await t.test(
    "une fiche publique signalée peut être masquée puis rétablie, avec sanction",
    async () => {
      const owner = await login("test2@gmail.com");
      const pet = (
        await json<Animal[]>("/animals", "GET", undefined, owner.cookie)
      )[0];
      const sheet = await json<EmergencySheet>(
        `/animals/${pet.id}/emergency`,
        "PUT",
        {
          active: true,
          photo: false,
          details: true,
          notes: false,
          contact: true,
          vet: false,
        },
        owner.cookie,
      );
      const token = sheet.snapshot
        .payload!.split("/#urgence/")[1]
        .split("?")[0];
      await json(`/public/emergency/${token}`);
      await json(
        `/public/emergency/${token}/report`,
        "POST",
        { message: "Le texte public contient une publicité." },
        owner.cookie,
        400,
      );
      const filed = await json<{ reference: string }>(
        `/public/emergency/${token}/report`,
        "POST",
        {
          name: "Publicité sur une fiche",
          message: "Le texte public contient une publicité.",
        },
        "",
        201,
      );
      let report = (await list("reports", "?pageSize=50")).items.find(
        (r) => r.reference === filed.reference,
      )!;
      assert.equal(report.targetType, "users");
      const context = await json<AdminRecord>(
        `/admin/reports/${report.id}`,
        "GET",
        undefined,
        admin.cookie,
      );
      assert.ok(context.choices!.includes("Profil masqué"));
      assert.equal(context.sanctionable, true);
      await act(
        "reports",
        report,
        "decide",
        { status: "Classé sans suite", accountAction: "Avertir le compte" },
        400,
      );
      report = await act("reports", report, "decide", {
        status: "Profil masqué",
        accountAction: "Avertir le compte",
      });
      assert.equal(report.accountAction, "Avertir le compte");
      assert.equal((await req(`/public/emergency/${token}`)).status, 451);
      const account = await json<AdminRecord>(
        `/admin/users/${owner.user.id}`,
        "GET",
        undefined,
        admin.cookie,
      );
      assert.equal(account.visibility, "Masqué");
      assert.ok(
        account.history!.some(
          (h) => h.action === "Avertissement après signalement",
        ),
      );
      report = await act("reports", report, "reopen");
      report = await act("reports", report, "decide", {
        status: "Profil rétabli",
      });
      assert.equal((await req(`/public/emergency/${token}`)).status, 200);
    },
  );

  await t.test(
    "un import validé est suivi, relancé et converti en ticket",
    async () => {
      const started = await json<{ id: string; status: string }>(
        "/imports",
        "POST",
        { name: "Carnet de santé — photo", kind: "Fichier" },
        regular.cookie,
        201,
      );
      assert.equal(started.status, "À analyser");
      await json(
        "/feedback",
        "POST",
        {
          name: "Rappel manquant",
          category: "Difficulté rencontrée",
          message: "Le rappel proposé n’a pas été retrouvé.",
          importId: started.id,
        },
        regular.cookie,
        201,
      );
      await json(
        "/feedback",
        "POST",
        {
          name: "x",
          category: "Suggestion",
          message: "y",
          importId: "inconnu",
        },
        regular.cookie,
        404,
      );
      let row = await json<AdminRecord>(
        `/admin/imports/${started.id}`,
        "GET",
        undefined,
        admin.cookie,
      );
      row = await act("imports", row, "retry");
      assert.equal(row.status, "Échoué");
      const ticket = await act("imports", row, "incident", {
        name: "Incident import",
      });
      assert.equal(ticket.importId, started.id);
      assert.equal(ticket.category, "Import IA");
      row = await json<AdminRecord>(
        `/admin/imports/${started.id}`,
        "GET",
        undefined,
        admin.cookie,
      );
      assert.equal(row.ticketId, ticket.id);
      assert.equal(row.status, "Pris en charge");
    },
  );

  await t.test(
    "les tentatives de connexion répétées créent une alerte à examiner",
    async () => {
      for (let i = 0; i < 5; i++)
        await session(
          "/auth/login",
          { email: "test3@gmail.com", password: "mauvais-mot-de-passe" },
          401,
        );
      const alert = (await list("security", "?scope=pending")).items.find(
        (s) =>
          s.name === "Tentatives de connexion répétées" &&
          s.message?.includes("test3@gmail.com") &&
          s.id !== "security-attempts",
      )!;
      assert.ok(alert, "alerte attendue");
      assert.ok(
        (await list("alerts", "?status=Non+lue")).items.some(
          (a) => a.id === alert.id,
        ),
      );
      const reviewed = await act("security", alert, "review");
      assert.equal(reviewed.status, "Examiné");
      await act("security", reviewed, "review", {}, 409);
    },
  );

  await t.test("un justificatif reçu est conservé et consultable", async () => {
    let pro = await json<AdminRecord>(
      "/admin/pros/maison",
      "GET",
      undefined,
      admin.cookie,
    );
    const missing = pro.documents!.find((d) => d.status === "Manquant")!;
    pro = await act("pros", pro, "proof-file", {
      document: missing.id,
      fileName: "attestation.png",
      file: { type: "image/png", content: PNG },
    });
    const received = pro.documents!.find((d) => d.id === missing.id)!;
    assert.equal(received.file, true);
    assert.equal(received.status, "À examiner");
    const file = await fetch(
      `${base}/admin/pros/maison/documents/${missing.id}/file`,
      {
        headers: { Cookie: admin.cookie },
      },
    );
    assert.equal(file.status, 200);
    assert.equal(file.headers.get("content-type"), "image/png");
    await json(
      `/admin/pros/maison/documents/${missing.id}/file`,
      "GET",
      undefined,
      regular.cookie,
      403,
    );
    await act(
      "pros",
      pro,
      "proof-file",
      { document: missing.id, file: { type: "text/plain", content: "abc" } },
      400,
    );
  });

  await t.test(
    "les notifications gardent les dossiers réglés et le type de compte se modifie",
    async () => {
      const resolved = (
        await list("alerts", "?status=R%C3%A9solue&pageSize=50")
      ).items;
      assert.ok(
        resolved.some(
          (a) => a.resource === "deletions" && a.issue === "Traitée",
        ),
        "la demande de suppression traitée reste visible comme résolue",
      );
      assert.ok(resolved.every((a) => a.read));
      const user = (await list("users", "?q=staying%40example.test")).items[0];
      assert.equal(user.accountType, "Particulier");
      const changed = await act("users", user, "edit", {
        name: user.name,
        email: user.email,
        accountType: "Professionnel",
      });
      assert.equal(changed.accountType, "Professionnel");
      await act(
        "users",
        changed,
        "edit",
        { name: user.name, email: user.email, accountType: "Autre" },
        400,
      );
    },
  );

  await t.test("le pilotage lit l’activité réelle des carnets", async () => {
    const pet = (
      await json<Animal[]>("/animals", "GET", undefined, regular.cookie)
    )[0];
    await json(
      "/reminders",
      "POST",
      { name: "Vermifuge", animal: pet.id, date: "2099-01-01" },
      regular.cookie,
      201,
    );
    const data = await json<{
      available: boolean;
      active: { count: number; total: number };
      zones: string[];
    }>("/admin/analytics", "GET", undefined, admin.cookie);
    assert.equal(data.available, true);
    assert.ok(data.active.total >= 1);
    assert.ok(
      data.active.count >= 1,
      "l’animal avec un rappel à venir est suivi",
    );
    assert.ok(data.zones.length >= 1);
  });

  await t.test(
    "la diffusion d’une annonce compte ses destinataires",
    async () => {
      const draft = await json<AdminRecord>(
        "/admin/announcements",
        "POST",
        { name: "Bienvenue", audience: "Tous", message: "Bonne découverte." },
        admin.cookie,
        201,
      );
      const published = await act("announcements", draft, "publish");
      assert.ok((published.recipients ?? 0) >= 4);
    },
  );
});
