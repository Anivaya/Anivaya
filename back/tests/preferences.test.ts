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
import type { AuthUser, DirectoryData, Profile } from "../../shared/account.ts";
import type { Dashboard as DashboardData } from "../../shared/models.ts";

test("Profil : préférences enregistrées et notifications de réservation selon le réglage", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "anivaya-preferences-test-")),
    db = openDatabase(join(root, "central.sqlite")),
    server = createApi(db, { userDatabaseDirectory: join(root, "accounts") });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    db.close();
    rmSync(root, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  let cookie = "";
  const call = (path: string, method = "GET", body?: unknown) =>
    fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const login = await call("/auth/login", "POST", {
    email: "test@gmail.com",
    password: DEMO_PASSWORD,
  });
  assert.equal(login.status, 200);
  cookie = login.headers.get("set-cookie")!.split(";")[0];
  const user = (await login.json()) as AuthUser;
  assert.deepEqual(user.profile.preferences, {
    language: null,
    freeOnly: false,
  });

  // Seuls les réglages envoyés changent ; les valeurs invalides sont refusées.
  assert.equal(
    (await call("/profile/preferences", "PATCH", { language: "de" })).status,
    400,
  );
  assert.equal(
    (await call("/profile/preferences", "PATCH", { freeOnly: "oui" })).status,
    400,
  );
  let profile = (await (
    await call("/profile/preferences", "PATCH", { language: "en" })
  ).json()) as Profile;
  assert.deepEqual(profile.preferences, { language: "en", freeOnly: false });
  profile = (await (
    await call("/profile/preferences", "PATCH", { freeOnly: true })
  ).json()) as Profile;
  assert.deepEqual(profile.preferences, { language: "en", freeOnly: true });
  // L’enregistrement du profil ne touche pas aux préférences.
  const { photo: _photo, preferences: _preferences, ...fields } = profile;
  profile = (await (
    await call("/profile", "PATCH", {
      ...fields,
      notifications: { ...profile.notifications, reservations: false },
    })
  ).json()) as Profile;
  assert.deepEqual(profile.preferences, { language: "en", freeOnly: true });
  assert.deepEqual(
    ((await (await call("/auth/session")).json()) as AuthUser).profile
      .preferences,
    { language: "en", freeOnly: true },
  );

  const notices = async () =>
    (
      (await (await call("/dashboard")).json()) as DashboardData
    ).notifications.filter((n) => n.id.startsWith("booking-"));
  const dashboard = (await (await call("/dashboard")).json()) as DashboardData;
  const directory = (await (await call("/directory")).json()) as DirectoryData;
  const pro = directory.professionals[0];
  const animal = dashboard.animals.find((a) =>
    pro.species ? pro.species.includes(a.species) : true,
  )!;
  const date = new Date(directory.today + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + 3);
  const input = {
    professional: pro.id,
    animal: animal.id,
    service: 0,
    date: date.toISOString().slice(0, 10),
    time: "15:30",
    contactName: "Camille Martin",
    email: "camille@example.test",
    note: "",
  };
  const before = (await notices()).length;
  // Réglage désactivé : la réservation n’ajoute aucune notification.
  let booked = await call("/bookings", "POST", input);
  assert.equal(booked.status < 300, true, await booked.clone().text());
  assert.equal((await notices()).length, before);
  // Réglage activé : confirmation, puis mise à jour de la même notification à l’annulation.
  await call("/profile", "PATCH", {
    ...fields,
    notifications: { ...profile.notifications, reservations: true },
  });
  booked = await call("/bookings", "POST", { ...input, time: "17:00" });
  assert.equal(booked.status < 300, true, await booked.clone().text());
  const { id } = (await booked.json()) as { id: string };
  let mine = (await notices()).find((n) => n.id === "booking-" + id)!;
  assert.equal(mine.category, "reservations");
  assert.equal(mine.title, `Rendez-vous confirmé · ${pro.name}`);
  assert.equal(
    (await call("/bookings/" + id, "PATCH", { status: "cancelled" })).status,
    200,
  );
  mine = (await notices()).find((n) => n.id === "booking-" + id)!;
  assert.equal(mine.title, `Rendez-vous annulé · ${pro.name}`);
  assert.equal(mine.read, false);
});
