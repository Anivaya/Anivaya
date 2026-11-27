/** Public destinations share the landing renderer, without an intermediate home route. */
const destinations: Record<string, string> = {
  fonctionnalites: "fonctionnalites",
  tarifs: "tarifs",
  faq: "faq",
  "liste-attente": "inscription",
  professionnels: "professionnels",
  cliniques: "cliniques",
  entreprises: "entreprises",
  "informations-legales": "mentions-legales",
  "mentions-legales": "mentions-legales",
  confidentialite: "confidentialite",
};
const aliases: Record<string, string> = {
  quotidien: "fonctionnalites",
  fonctionnement: "comment",
  engagement: "sante",
  prochainement: "bientot",
  questions: "faq",
  bienvenue: "inscription",
  moments: "partage",
};
export function publicSection(hash: string): string | null {
  const [page, section] = (hash.replace(/^#/, "").split("?")[0] || "accueil").split("/");
  if (page === "accueil") return Object.hasOwn(aliases, section) ? aliases[section] : section || "accueil";
  return !section && Object.hasOwn(destinations, page) ? destinations[page] : null;
}
/** Legal texts form two pages; each "## " part is a block "<page>-<slug of its French title>". */
export const legalPages = ["mentions-legales", "confidentialite"] as const;
export function legalBlockId(page: string, title: string): string {
  const slug = title.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${page}-${slug}`;
}
// Former standalone pages now open their part of a merged page.
destinations["conditions-utilisation"] = legalBlockId("mentions-legales", "Conditions d’utilisation");
destinations.cookies = legalBlockId("confidentialite", "Cookies");
export function legalPage(section: string): string | null {
  const target = Object.hasOwn(destinations, section) ? destinations[section] : section;
  return legalPages.find(page => target === page || target.startsWith(page + "-")) ?? null;
}
/** Resolve the containing view even before its asynchronously loaded headings exist. */
export function publicView(section: string): string {
  const legal = legalPage(section);
  if (legal) return legal;
  if (section === "professionnels" || section.startsWith("pro-")) return "professionnels";
  if (section === "cliniques" || section.startsWith("clinique-")) return "cliniques";
  if (section === "entreprises" || section.startsWith("entreprise-")) return "entreprises";
  return "accueil";
}
