import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import nodemailer from "nodemailer";
import { sendMail, mailDelivers, excludeFromMail } from "../api/mail.ts";
import { mailConfiguration } from "../api/mail-config.ts";
import { testEnvironment } from "../../scripts/test-environment.ts";

const mail = { to: "recipient@anivaya-courrier.fr", subject: "Invitation Anivaya", text: "Bonjour <script>\n\nBienvenue & merci", action: { label: "Ouvrir", url: "https://anivaya.com/#invitation/test" } };

test("mail delivery validates configuration and handles provider failures without leaking secrets", async t => {
  const saved = { ...process.env };
  const root = mkdtempSync(join(tmpdir(), "anivaya-mail-"));
  for (const key of Object.keys(process.env)) delete process.env[key];
  Object.assign(process.env, testEnvironment(), { MAIL_PROVIDER: "resend", RESEND_API_KEY: "fixture-secret", MAIL_FROM: "Anivaya <sender@anivaya.test>", MAIL_REPLY_TO: "support@anivaya.test", MAIL_OUTBOX: root });
  t.after(() => {
    for (const key of Object.keys(process.env)) delete process.env[key];
    Object.assign(process.env, saved);
    rmSync(root, { recursive: true, force: true });
  });
  const errors: string[] = [];
  t.mock.method(console, "error", (...args: unknown[]) => errors.push(args.join(" ")));

  await t.test("temporary HTTP failures reuse exactly the same payload and idempotency key", async t => {
    const calls: RequestInit[] = [];
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
      calls.push(init);
      return calls.length === 1 ? new Response("unavailable", { status: 503 }) : Response.json({ id: "email-id" });
    });
    assert.equal(await sendMail(mail), "sent");
    assert.equal(calls.length, 2);
    assert.equal(calls[0].body, calls[1].body);
    assert.deepEqual(calls[0].headers, calls[1].headers);
    assert.ok((calls[0].headers as Record<string, string>)["Idempotency-Key"]);
    const body = JSON.parse(calls[0].body as string);
    assert.equal(body.reply_to, "support@anivaya.test");
    assert.match(body.html, /&lt;script&gt;/);
    assert.match(body.text, /https:\/\/anivaya.com\/#invitation\/test/);
  });
  await t.test("ambiguous network errors retry safely; long rate limits stop without local fallback", async t => {
    let attempts = 0;
    const keys: string[] = [];
    const mock = t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
      keys.push((init.headers as Record<string, string>)["Idempotency-Key"]);
      if (++attempts < 3) throw new Error("fixture-secret must never be logged");
      return Response.json({ id: "email-id" });
    });
    assert.equal(await sendMail(mail), "sent");
    assert.equal(new Set(keys).size, 1);
    mock.mock.mockImplementation(async () => new Response("quota", { status: 429, headers: { "retry-after": "60" } }));
    assert.equal(await sendMail(mail), "failed");
    assert.equal(mock.mock.callCount(), 4);
    assert.deepEqual(readdirSync(root), []);
  });
  await t.test("permanent errors and malformed success are never reported as sent", async t => {
    let attempts = 0;
    const mock = t.mock.method(globalThis, "fetch", async () => { attempts++; return new Response("private provider detail", { status: 403 }); });
    assert.equal(await sendMail(mail), "failed");
    assert.equal(attempts, 1);
    mock.mock.mockImplementation(async () => Response.json({}));
    assert.equal(await sendMail(mail), "failed");
  });
  await t.test("incomplete, invalid, disabled, preview and demo configurations do not contact a provider", async t => {
    t.mock.method(globalThis, "fetch", () => { assert.fail("unexpected external request"); });
    delete process.env.MAIL_FROM;
    assert.equal(mailDelivers(), false);
    assert.equal(await sendMail(mail), "failed");
    process.env.MAIL_FROM = "Anivaya <sender@anivaya.test>";
    process.env.MAIL_PROVIDER = "typo";
    assert.equal(await sendMail(mail), "failed");
    process.env.MAIL_PROVIDER = "disabled";
    assert.equal(await sendMail(mail), "failed");
    process.env.MAIL_PROVIDER = "resend";
    process.env.ANIVAYA_TESTING_PREVIEW = "1";
    assert.equal(await sendMail(mail), "skipped");
    delete process.env.ANIVAYA_TESTING_PREVIEW;
    excludeFromMail(["demo@anivaya-courrier.fr"]);
    assert.equal(await sendMail({ ...mail, to: "demo@anivaya-courrier.fr" }), "skipped");
    assert.equal(await sendMail({ ...mail, to: "person@example.test" }), "skipped");
    assert.equal(await sendMail({ ...mail, to: "first@anivaya.fr,second@anivaya.fr" }), "failed");
    assert.equal(await sendMail({ ...mail, subject: "subject\r\nBcc: other@anivaya.fr" }), "failed");
    assert.equal(await sendMail({ ...mail, action: { label: "Open", url: "javascript:alert(1)" } }), "failed");
    assert.deepEqual(readdirSync(root), []);
  });
  await t.test("explicit SMTP cannot silently fall back to local files or accept rejected recipients", async t => {
    process.env.MAIL_PROVIDER = "smtp";
    assert.equal(await sendMail(mail), "failed");
    process.env.SMTP_HOST = "smtp.test.invalid";
    process.env.SMTP_PORT = "invalid";
    assert.ok(mailConfiguration().issues.some(issue => issue.includes("SMTP_PORT")));
    process.env.SMTP_PORT = "587";
    const mock = t.mock.method(nodemailer, "createTransport", () => ({ sendMail: async () => ({ accepted: [], rejected: [mail.to] }) }) as unknown as ReturnType<typeof nodemailer.createTransport>);
    assert.equal(await sendMail(mail), "failed");
    mock.mock.mockImplementation(() => ({ sendMail: async () => ({ accepted: [mail.to], rejected: [] }) }) as unknown as ReturnType<typeof nodemailer.createTransport>);
    assert.equal(await sendMail(mail), "sent");
    assert.deepEqual(readdirSync(root), []);
  });
  assert.ok(!errors.join(" ").includes("fixture-secret"));
  assert.ok(!errors.join(" ").includes("private provider detail"));
});
