import { useState } from "react";
import type { KeyboardEvent } from "react";
import { PASSWORD_RULE, passwordProblem } from "../../../../shared/account.ts";
import { api } from "../../shared/services/api.ts";
import { errorField, errorMessage } from "../../shared/types.ts";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import Icon from "../../shared/ui/Icon.tsx";
import PasswordSuggestion from "../auth/PasswordSuggestion.tsx";

type Values = { password: string; confirmPassword: string };
const empty: Values = { password: "", confirmPassword: "" };

/**
 * Changement direct du mot de passe depuis le profil : il ne dépend pas de l'envoi
 * d'e-mails. Un mot de passe peut être généré en tête ; les autres sessions sont fermées.
 * Placé dans le formulaire du profil, il n'est pas lui-même un <form> (pas d'imbrication) :
 * le bouton et la touche Entrée envoient la demande sans enregistrer le reste du profil.
 */
export default function PasswordChange() {
  const tr = useText();
  const [values, setValues] = useState<Values>(empty);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; field?: string; error?: boolean } | null>(null);
  // Change à chaque enregistrement pour repartir d'une suggestion vide.
  const [round, setRound] = useState(0);

  async function submit() {
    if (busy) return;
    const problem = passwordProblem(values.password)
        ? { text: passwordProblem(values.password)!, field: "password" }
        : values.password !== values.confirmPassword
          ? { text: "Les deux mots de passe ne correspondent pas.", field: "confirmPassword" }
          : null;
    if (problem) {
      setFeedback({ ...problem, error: true });
      document.getElementById("change-" + problem.field)?.focus();
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await api.changePassword(values);
      setValues(empty);
      setVisible(false);
      setRound((n) => n + 1);
      setFeedback({ text: "Mot de passe modifié. Vos autres sessions ont été fermées." });
    } catch (failure) {
      const field = errorField(failure);
      setFeedback({ text: errorMessage(failure), field, error: true });
      if (field) document.getElementById("change-" + field)?.focus();
    } finally {
      setBusy(false);
    }
  }

  function onEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void submit();
  }

  const input = (name: keyof Values, label: string, autoComplete: string) => (
    <div className="field">
      <label htmlFor={"change-" + name}>{tr(label)}</label>
      <div className="password-field">
        <input
          id={"change-" + name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          maxLength={256}
          value={values[name]}
          aria-invalid={feedback?.field === name || undefined}
          onChange={(e) => setValues({ ...values, [name]: e.target.value })}
          onKeyDown={onEnter}
        />
        <button
          className="password-toggle"
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={tr(visible ? "Masquer le mot de passe" : "Afficher le mot de passe")}
          aria-pressed={visible}
        >
          <Icon name={visible ? "eye-off" : "eye"} />
        </button>
      </div>
    </div>
  );

  return (
    <div className="password-change" role="group" aria-label={tr("Modifier le mot de passe")} aria-busy={busy}>
      <PasswordSuggestion
        key={round}
        current={values.password}
        note="Notez-le dans un endroit sûr : il ne sera plus affiché après l’enregistrement. Vous pouvez aussi saisir le vôtre."
        onUse={(password) => {
          setValues((current) => ({ ...current, password, confirmPassword: password }));
          setVisible(true);
          setFeedback(null);
        }}
      />
      {input("password", "Nouveau mot de passe", "new-password")}
      <p className="field-help">{tr(PASSWORD_RULE)}</p>
      {input("confirmPassword", "Confirmer le nouveau mot de passe", "new-password")}
      <button className="button" type="button" disabled={busy} onClick={() => void submit()}>
        {tr(busy ? "Enregistrement…" : "Modifier le mot de passe")}
      </button>
      <p className={"field-help security-note" + (feedback?.error ? " field-error" : "")} role="status">
        {feedback ? tr(feedback.text) : ""}
      </p>
    </div>
  );
}
