/** Contrats JSON des Rencontres (projets de saillie) : annonces partagées entre tous les comptes. */

export const meetingSpecies = ["Chien", "Chat"] as const;
export const meetingSexes = ["Mâle", "Femelle"] as const;
/** Limites communes au formulaire et à l’API. */
export const meetingLimits = {
  city: 80,
  traits: 3,
  trait: 24,
  intro: 140,
  loves: 3,
  love: 60,
  description: 600,
  note: 400,
} as const;

/** Annonce d’un animal, telle que la voit le compte connecté. */
export interface MeetingProfile {
  id: string;
  /** Propriétaire : compte de l’application ou membre fictif des exemples. */
  owner: string;
  ownerName: string;
  /** Annonce du compte connecté ; `animal` désigne alors l’animal de son espace. */
  mine: boolean;
  animal: string;
  /** Annonce d’exemple : son propriétaire fictif ne répond pas aux messages. */
  example: boolean;
  name: string;
  species: (typeof meetingSpecies)[number];
  breed: string;
  sex: (typeof meetingSexes)[number];
  /** Âge en années, ou null si la date de naissance n’est pas renseignée. */
  age: number | null;
  city: string;
  /** URL de la photo, sinon null. */
  photo: string | null;
  traits: string[];
  /** Phrase d’accroche, à la première personne. */
  intro: string;
  /** Ce que l’animal aime (trois éléments au plus). */
  loves: string[];
  /** Le projet de rencontre, décrit par le propriétaire. */
  description: string;
  /** Mot du propriétaire. */
  note: string;
  favorite: boolean;
}
export interface MeetingData {
  me: string;
  profiles: MeetingProfile[];
}
/** Publication ou mise à jour de l’annonce d’un de ses animaux. */
export interface MeetingInput {
  city: string;
  traits: string[];
  intro: string;
  loves: string[];
  description: string;
  note: string;
}
