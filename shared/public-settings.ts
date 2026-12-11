import type { LegalContent } from "./legal.ts";

export interface PublicSettings {
  legal: LegalContent | null;
  emailFormsAvailable: boolean;
  aiImportAvailable: boolean;
  testingPreview: boolean;
  /** Les e-mails partent réellement (sinon les liens d’invitation sont montrés à l’admin). */
  mailDelivery: boolean;
  /** Les offres payantes peuvent être souscrites (sinon : liste d’attente). */
  checkout: boolean;
}
