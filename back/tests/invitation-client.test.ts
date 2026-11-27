/// <reference lib="dom" />
import test from "node:test";
import assert from "node:assert/strict";
import { api } from "../../front/src/shared/services/api.ts";
import { copyPassword } from "../../front/src/shared/utils/copyPassword.ts";

test("une session refusée après inscription ne fait pas perdre les identifiants affichés", async (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  const events: string[] = [];
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    dispatchEvent: (event: Event) => { events.push(event.type); },
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ error: "Session expirée" }), { status: 401 }));
  await assert.rejects(api.acceptInvitation("a".repeat(64), false), /Session expirée/);
  assert.deepEqual(events, [], "la fenêtre du mot de passe reste sur sa page");
  await assert.rejects(api.acceptInvitation("a".repeat(64)), /Session expirée/);
  assert.deepEqual(events, ["anivaya-session-expired"], "le parcours habituel conserve la redirection");
});

test("copie du mot de passe : API disponible, absente ou refusée", async (t) => {
  const saved = ["navigator", "document"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  t.after(() => {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  const actions: string[] = [];
  const input = { focus: () => actions.push("focus"), select: () => actions.push("select") } as unknown as HTMLInputElement;
  const clipboard = { writeText: async (value: string) => { actions.push(value); } };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard } });
  Object.defineProperty(globalThis, "document", { configurable: true, value: { execCommand: () => true } });
  assert.equal(await copyPassword("Test-2026!", input), true);
  assert.deepEqual(actions, ["Test-2026!"]);
  actions.length = 0;
  clipboard.writeText = async () => { throw new Error("refusé"); };
  assert.equal(await copyPassword("Test-2026!", input), true);
  assert.deepEqual(actions, ["focus", "select"]);
  actions.length = 0;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
  Object.defineProperty(globalThis, "document", { configurable: true, value: { execCommand: () => false } });
  assert.equal(await copyPassword("Test-2026!", input), false, "pas de faux succès si la copie échoue");
  assert.deepEqual(actions, ["focus", "select"]);
});
