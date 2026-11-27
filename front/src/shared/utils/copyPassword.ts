/** La copie peut être refusée (permissions, HTTP). Le champ reste sélectionnable. */
export async function copyPassword(value: string, input: HTMLInputElement | null): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Repli pour les navigateurs qui refusent l’API du presse-papiers.
  }
  input?.focus();
  input?.select();
  try {
    return Boolean(input && document.execCommand("copy"));
  } catch {
    return false;
  }
}
