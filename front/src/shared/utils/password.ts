import { passwordProblem } from "../../../../shared/account.ts";

// Caractères sans ambiguïté de lecture (pas de I/l/1, O/0) : le mot de passe peut être recopié.
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const SYMBOLS = "-_!?@#%+=";
const ALL = UPPER + LOWER + DIGITS + SYMBOLS;

/** Entier aléatoire dans [0, n[, sans biais (n ≤ 256). */
function randomIndex(n: number) {
  const limit = 256 - (256 % n);
  const byte = new Uint8Array(1);
  do crypto.getRandomValues(byte);
  while (byte[0] >= limit);
  return byte[0] % n;
}
const pick = (set: string) => set[randomIndex(set.length)];

/**
 * Mot de passe aléatoire de 16 caractères, généré dans le navigateur de la personne :
 * ni l'administration ni le serveur ne le voient en clair. Il respecte la règle du site
 * (majuscule, minuscule, chiffre et caractère spécial).
 */
export function generatePassword(length = 16): string {
  const chars = [pick(UPPER), pick(LOWER), pick(DIGITS), pick(SYMBOLS)];
  while (chars.length < length) chars.push(pick(ALL));
  // Mélange de Fisher-Yates : les caractères imposés ne restent pas en tête.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  const password = chars.join("");
  return passwordProblem(password) ? generatePassword(length) : password;
}
