export interface LegalSection { id: string; title: string; paragraphs: string[] }
export interface LegalContent {
  reviewed: boolean;
  sections: LegalSection[];
  /** Optional reviewed translations; same section ids as `sections`, French remains the fallback. */
  translations?: { en?: LegalSection[] };
}
