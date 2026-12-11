import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { demoPassword } from "../api/demo-config.ts";
import { validateProductionConfig } from "../api/config.ts";
import { authentication, demoAccounts, emptyAccounts } from "../api/auth.ts";
import type { Account } from "../api/auth.ts";
import { openDatabase } from "../database/connection.ts";
import { testEnvironment } from "../../scripts/test-environment.ts";

const temporaryPassword = () => `Test-${randomBytes(24).toString("hex")}!`;

function restoreEnvironment(saved: NodeJS.ProcessEnv) {
  for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
  Object.assign(process.env, saved);
}

test("demo startup requires a private password only when hosted demos are enabled", () => {
  const saved = { ...process.env };
  try {
    const isolated = testEnvironment();
    restoreEnvironment(isolated);
    Object.assign(process.env, {
      NODE_ENV: "production", DATABASE_PATH: join(tmpdir(), "unused-demo-config.sqlite"),
      APP_URL: "https://demo.example.com", PUBLIC_SITE_URL: "https://demo.example.com",
      ALLOWED_ORIGINS: "https://demo.example.com", SMTP_HOST: "smtp.test.invalid",
      MAIL_PROVIDER: "smtp", MAIL_FROM: "test@test.invalid", MFA_ENCRYPTION_KEY: "ab".repeat(32),
      LEGAL_CONTENT_JSON: JSON.stringify({ reviewed: true, sections: ["mentions-legales", "confidentialite", "cookies"].map(id => ({ id, title: id, paragraphs: ["Contenu de test uniquement."] })) }),
    });
    delete process.env.ANIVAYA_DEMO_PASSWORD;
    assert.doesNotThrow(validateProductionConfig, "standard production has no demo credentials");
    process.env.ANIVAYA_LIMITED_LAUNCH = "1";
    process.env.MAIL_PROVIDER = "disabled";
    process.env.REMINDERS_MODE = "disabled";
    assert.doesNotThrow(validateProductionConfig, "limited launch without demos needs no password");
    process.env.ANIVAYA_DEMO_ACCOUNTS = "1";
    assert.throws(validateProductionConfig, /ANIVAYA_DEMO_PASSWORD/);
    for (const value of ["", "weak", "A!" + "a".repeat(255)]) {
      process.env.ANIVAYA_DEMO_PASSWORD = value;
      assert.throws(validateProductionConfig, /ANIVAYA_DEMO_PASSWORD/);
    }
    const password = temporaryPassword();
    process.env.ANIVAYA_DEMO_PASSWORD = password;
    assert.doesNotThrow(validateProductionConfig);
    assert.equal(demoPassword(), password);
    assert.notEqual(testEnvironment().ANIVAYA_DEMO_PASSWORD, password, "tests replace inherited demo credentials");
    delete process.env.ANIVAYA_LIMITED_LAUNCH;
    process.env.ANIVAYA_TESTING_PREVIEW = "1";
    for (const key of ["APP_URL", "PUBLIC_SITE_URL", "ALLOWED_ORIGINS"]) process.env[key] = "https://demo-test.vercel.app";
    assert.doesNotThrow(validateProductionConfig);
    delete process.env.ANIVAYA_DEMO_PASSWORD;
    assert.throws(validateProductionConfig, /ANIVAYA_DEMO_PASSWORD/);
  } finally { restoreEnvironment(saved); }
});

for (const empty of [false, true]) {
  test(`configured demo password seeds ${empty ? "empty" : "sample"} accounts without resetting existing passwords or data`, async () => {
    const saved = { ...process.env };
    const root = mkdtempSync(join(tmpdir(), "anivaya-demo-password-"));
    const databasePath = join(root, "central.sqlite");
    const password = temporaryPassword();
    restoreEnvironment(testEnvironment());
    process.env.ANIVAYA_DEMO_PASSWORD = password;
    let db = openDatabase(databasePath, true, empty);
    let auth: ReturnType<typeof authentication> | undefined;
    try {
      delete process.env.ANIVAYA_DEMO_PASSWORD;
      assert.throws(() => authentication(db, join(root, "accounts"), empty), /ANIVAYA_DEMO_PASSWORD/);
      process.env.ANIVAYA_DEMO_PASSWORD = password;
      auth = authentication(db, join(root, "accounts"), empty);
      await auth.ready;
      const accounts = db.prepare("SELECT * FROM accounts ORDER BY id").all<Account>();
      assert.equal(accounts.length, (empty ? emptyAccounts : demoAccounts).length);
      for (const account of accounts) assert.equal(await auth.verifyPassword(account, password), true);
      const workspace = auth.workspace(accounts[0]);
      workspace.exec("CREATE TABLE retained_test_data(value TEXT)");
      workspace.prepare("INSERT INTO retained_test_data VALUES (?)").run("keep this record");
      const roles = db.prepare("SELECT * FROM admin_members ORDER BY account").all();
      auth.close(); auth = undefined; db.close();

      const changedPassword = temporaryPassword();
      process.env.ANIVAYA_DEMO_PASSWORD = changedPassword;
      db = openDatabase(databasePath, true, empty);
      auth = authentication(db, join(root, "accounts"), empty);
      await auth.ready;
      const after = db.prepare("SELECT * FROM accounts ORDER BY id").all<Account>();
      assert.deepEqual(after, accounts, "existing hashes and accounts must not be rewritten");
      assert.deepEqual(db.prepare("SELECT * FROM admin_members ORDER BY account").all(), roles);
      for (const account of after) {
        assert.equal(await auth.verifyPassword(account, password), true);
        assert.equal(await auth.verifyPassword(account, changedPassword), false);
      }
      assert.equal(auth.workspace(after[0]).prepare("SELECT value FROM retained_test_data").get()!.value, "keep this record");
    } finally {
      auth?.close(); db.close(); restoreEnvironment(saved);
      assert.ok(resolve(root).startsWith(resolve(tmpdir()) + sep));
      rmSync(root, { recursive: true, force: true });
    }
  });
}
