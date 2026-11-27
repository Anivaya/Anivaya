import { useState } from "react";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import { generatePassword } from "../../shared/utils/password.ts";
import { copyPassword } from "../../shared/utils/copyPassword.ts";

/**
 * Propose un mot de passe aléatoire, généré dans le navigateur et affiché à la personne
 * seule, avec un bouton pour le copier. L'encadré disparaît dès que le champ ne contient
 * plus ce mot de passe (la personne a saisi le sien).
 */
export default function PasswordSuggestion({
  current,
  onUse,
  initial = "",
  note = "Notez-le dans un endroit sûr : il ne sera plus affiché après la création du compte. Vous pouvez aussi saisir le vôtre.",
}: {
  current: string;
  onUse: (password: string) => void;
  /** Rappel affiché sous le mot de passe généré, selon le contexte (inscription, profil). */
  note?: string;
  /** Mot de passe déjà généré et pré-rempli par le formulaire, affiché dès l'ouverture. */
  initial?: string;
}) {
  const tr = useText();
  const [generated, setGenerated] = useState(initial);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const shown = Boolean(generated) && current === generated;
  function generate() {
    const password = generatePassword();
    setGenerated(password);
    setCopied(false);
    setCopyFailed(false);
    onUse(password);
  }
  async function copy() {
    const success = await copyPassword(generated, document.getElementById("generated-password") as HTMLInputElement | null);
    setCopied(success);
    setCopyFailed(!success);
  }
  return (
    <div className="generated-password">
      <button type="button" className="text-button" onClick={generate}>
        {tr(shown ? "Générer un autre mot de passe" : "Générer un mot de passe")}
      </button>
      {shown && (
        <div className="generated-password__box">
          <label htmlFor="generated-password">{tr("Mot de passe généré")}</label>
          <div className="generated-password__row">
            <input id="generated-password" readOnly value={generated} onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="button outline" onClick={copy}>
              {tr(copied ? "Copié" : "Copier")}
            </button>
          </div>
          <p className="field-help" role="status">
            {copyFailed ? tr("Copie automatique indisponible. Sélectionnez le mot de passe et copiez-le manuellement.") : tr(note)}
          </p>
        </div>
      )}
    </div>
  );
}
