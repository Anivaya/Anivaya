import test from "node:test";
import assert from "node:assert/strict";
import { generatePassword } from "../../front/src/shared/utils/password.ts";
import { passwordProblem } from "../../shared/account.ts";

test("Mot de passe généré : règle du site, lisible et jamais répété", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const password = generatePassword();
    assert.equal(password.length, 16);
    assert.equal(passwordProblem(password), null, password);
    assert.match(password, /\d/);
    assert.doesNotMatch(password, /[IlO01]/, "pas de caractère ambigu");
    seen.add(password);
  }
  assert.equal(seen.size, 500);
});
