import test from "node:test";
import assert from "node:assert/strict";
import { legalPage, publicSection, publicView } from "../../shared/public-routes.ts";
import { translationScope } from "../../shared/translations.ts";
import { pageTitle } from "../../front/src/shared/layout/pageTitle.ts";

test("direct public links and legacy links resolve the same view before content loads", () => {
  for (const section of ["fonctionnalites", "tarifs", "faq", "professionnels", "cliniques", "entreprises", "mentions-legales", "confidentialite"]) {
    assert.equal(publicSection(`#${section}`), section);
    assert.equal(publicSection(`#accueil/${section}`), section);
    assert.equal(translationScope(`#${section}`, false), "home");
    assert.equal(pageTitle(`#${section}`), pageTitle(`#accueil/${section}`));
  }
  for (const section of ["mentions-legales", "confidentialite"]) {
    assert.equal(publicView(section), section);
    assert.equal(publicView(section + "-haut"), section);
  }
  // Former standalone pages open their part of the merged pages.
  assert.equal(publicSection("#conditions-utilisation"), "mentions-legales-conditions-d-utilisation");
  assert.equal(publicSection("#cookies"), "confidentialite-cookies");
  assert.equal(publicView("confidentialite-cookies"), "confidentialite");
  assert.equal(legalPage("cookies"), "confidentialite");
  assert.equal(publicSection("#informations-legales"), "mentions-legales");
  assert.equal(pageTitle("#confidentialite", undefined, "en"), "Anivaya · Privacy and cookies");
  assert.equal(pageTitle("#cookies", undefined, "en"), "Anivaya · Privacy and cookies");
  assert.equal(publicSection("#liste-attente"), "inscription");
  assert.equal(publicSection("#accueil/bienvenue"), "inscription");
  assert.equal(publicSection("#accueil/questions"), "faq");
});

test("public destinations do not capture account, directory or unknown routes", () => {
  for (const hash of ["#inscription", "#partage", "#annuaire", "#admin/professionnels", "#informations", "#contact", "#confidentialite/invalide", "#toString", "#__proto__"])
    assert.equal(publicSection(hash), null, hash);
  assert.equal(pageTitle("#inscription"), "Anivaya · Inscription");
  assert.equal(publicSection(""), "accueil");
});
