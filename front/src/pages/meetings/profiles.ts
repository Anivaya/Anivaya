/**
 * Rencontres pour saillies : critères de recherche appliqués aux annonces servies par l’API.
 */
import type { MeetingProfile } from "../../../../shared/meetings.ts";
export type { MeetingProfile } from "../../../../shared/meetings.ts";

export interface MeetingFilters {
  species: string;
  sex: string;
  city: string;
  breed: string;
}

export const emptyMeetingFilters: MeetingFilters = {
  species: "",
  sex: "",
  city: "",
  breed: "",
};

/** Comparaison sans accents ni casse (villes et races saisies ou venues de l’adresse). */
export const normalizeText = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Critères lus dans l’adresse ; toute valeur inconnue est ignorée. */
export function parseMeetingFilters(search = ""): MeetingFilters {
  const query = new URLSearchParams(search);
  const one = (name: string, allowed: string[]) => {
    const value = query.get(name) || "";
    return allowed.includes(value) ? value : "";
  };
  return {
    species: one("species", ["Chien", "Chat"]),
    sex: one("sex", ["Mâle", "Femelle"]),
    city: (query.get("city") || "").slice(0, 80),
    breed: (query.get("breed") || "").slice(0, 80),
  };
}

/** Route de la page Rencontres (ou de la connexion qui y mène) avec les critères renseignés. */
export function meetingRoute(filters: MeetingFilters, base = "rencontres") {
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value.trim()),
  );
  return `${base}${query.size ? `/?${query}` : ""}`;
}

/** Races présentes dans les annonces, pour l’espèce choisie. */
export function meetingBreeds(profiles: MeetingProfile[], species: string) {
  return [
    ...new Set(
      profiles
        .filter((item) => !species || item.species === species)
        .map((item) => item.breed),
    ),
  ].sort((a, b) => a.localeCompare(b, "fr"));
}

export function matchingProfiles(
  profiles: MeetingProfile[],
  filters: MeetingFilters,
) {
  const city = normalizeText(filters.city);
  const breed = normalizeText(filters.breed);
  return profiles.filter(
    (item) =>
      (!filters.species || item.species === filters.species) &&
      (!filters.sex || item.sex === filters.sex) &&
      normalizeText(item.city).includes(city) &&
      (!breed || normalizeText(item.breed) === breed),
  );
}

/** Âge affiché d’une annonce : texte à traduire et sa valeur, ou null s’il est inconnu. */
export function meetingAge(item: MeetingProfile): [string, number[]] | null {
  if (item.age === null) return null;
  return item.age < 1
    ? ["Moins d’un an", []]
    : [item.age === 1 ? "{0} an" : "{0} ans", [item.age]];
}
