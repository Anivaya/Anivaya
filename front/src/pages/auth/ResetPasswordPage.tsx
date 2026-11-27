import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { PASSWORD_RULE, passwordProblem } from "../../../../shared/account.ts";
import Icon from "../../shared/ui/Icon.tsx";
import { api } from "../../shared/services/api.ts";
import { errorMessage } from "../../shared/types.ts";
import { AuthLayout } from "./AuthPage.tsx";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import { usePublicAvailability } from "../../shared/publicAvailability.ts";

type Step = "request" | "sent" | "checking" | "new" | "unavailable" | "success";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Mot de passe oublié : un lien valable une heure est envoyé par e-mail ; il ouvre cette
 * page avec son jeton (#mot-de-passe/<jeton>) pour choisir un nouveau mot de passe.
 */
export default function ResetPasswordPage({
  token,
  email: initialEmail = "",
  invitationToken,
}: {
  /** Jeton du lien reçu par e-mail ; absent pour la demande de lien. */
  token?: string;
  /** E-mail du compte connecté, proposé par défaut. */
  email?: string;
  invitationToken?: string;
}) {
  const tr = useText();
  const { mailDelivery } = usePublicAvailability();
  const invitation = /^[a-f0-9]{64}$/.test(invitationToken ?? "") ? invitationToken : undefined;
  const loginHref = invitation ? `#connexion/invitation/${invitation}` : "#connexion";
  const requestHref = invitation ? `#reinitialisation/invitation/${invitation}` : "#reinitialisation";
  const [step, setStep] = useState<Step>(
    token === undefined ? "request" : "checking",
  );
  const [email, setEmail] = useState(initialEmail);
  const [passwords, setPasswords] = useState({ password: "", confirm: "" });
  const [visible, setVisible] = useState({ password: false, confirm: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!invitation || token !== undefined) return;
    const controller = new AbortController();
    api.invitationPreview(invitation, controller.signal)
      .then((preview) => { if (!controller.signal.aborted) setEmail(preview.email); })
      .catch(() => { /* La récupération classique reste disponible si l’invitation a expiré. */ });
    return () => controller.abort();
  }, [invitation, token]);
  // Chaque étape remplace le contenu : le titre reçoit le focus pour l’annoncer.
  useEffect(() => title.current?.focus(), [step]);
  // Le lien reçu est vérifié avant d’afficher le formulaire.
  useEffect(() => {
    if (token === undefined) return;
    let active = true;
    api
      .passwordResetStatus(token)
      .then(({ valid }) => active && setStep(valid ? "new" : "unavailable"))
      .catch(() => active && setStep("unavailable"));
    return () => {
      active = false;
    };
  }, [token]);

  function show(next: Step) {
    setStep(next);
    setErrors({});
    if (next !== "new") {
      setPasswords({ password: "", confirm: "" });
      setVisible({ password: false, confirm: false });
    }
  }
  async function request(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!EMAIL.test(email.trim())) {
      setErrors({ email: "Indiquez une adresse e-mail valide." });
      document.getElementById("reset-email")?.focus();
      return;
    }
    setBusy(true);
    try {
      await api.requestPasswordReset(email.trim(), invitation);
      show("sent");
    } catch (failure) {
      setErrors({ email: errorMessage(failure) });
    } finally {
      setBusy(false);
    }
  }
  async function choose(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found: Record<string, string> = {};
    // Même règle que la création de compte.
    const problem = passwordProblem(passwords.password);
    if (problem) found.password = problem;
    if (!passwords.confirm || passwords.confirm !== passwords.password)
      found.confirm = "Les deux mots de passe doivent être identiques.";
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      document.getElementById("reset-" + first)?.focus();
      return;
    }
    setBusy(true);
    try {
      await api.resetPassword({
        token: token ?? "",
        password: passwords.password,
        confirmPassword: passwords.confirm,
      });
      show("success");
    } catch (failure) {
      setErrors({ password: errorMessage(failure) });
    } finally {
      setBusy(false);
    }
  }

  const titles: Record<Step, string> = {
    request: "Réinitialiser votre mot de passe",
    sent: mailDelivery ? "Vérifiez votre boîte e-mail" : "Demande enregistrée",
    checking: "Vérification du lien…",
    new: "Choisissez un nouveau mot de passe",
    unavailable: "Ce lien ne peut plus être utilisé",
    success: "Mot de passe modifié",
  };
  const intro = {
    request: mailDelivery
      ? "Recevez un lien par e-mail pour choisir un nouveau mot de passe."
      : "Aucun e-mail n’est envoyé dans cet environnement. Contactez l’administration pour récupérer l’accès à votre compte existant.",
    new: "Choisissez un mot de passe et confirmez-le ci-dessous.",
  }[step as "request" | "new"];
  const passwordField = (
    key: "password" | "confirm",
    label: string,
    help?: string,
  ) => (
    <div className="field">
      <label htmlFor={"reset-" + key}>{tr(label)}</label>
      <div className="password-field">
        <input
          id={"reset-" + key}
          type={visible[key] ? "text" : "password"}
          autoComplete="new-password"
          maxLength={256}
          value={passwords[key]}
          onChange={(e) => {
            setPasswords({ ...passwords, [key]: e.target.value });
            setErrors({ ...errors, [key]: "" });
          }}
          aria-invalid={errors[key] ? true : undefined}
          aria-describedby={
            (help ? `reset-${key}-help ` : "") + `reset-${key}-error`
          }
          required
        />
        <button
          type="button"
          className="password-toggle"
          aria-pressed={visible[key]}
          aria-label={tr(
            key === "password"
              ? visible[key]
                ? "Masquer le nouveau mot de passe"
                : "Afficher le nouveau mot de passe"
              : visible[key]
                ? "Masquer la confirmation"
                : "Afficher la confirmation",
          )}
          onClick={() => setVisible({ ...visible, [key]: !visible[key] })}
        >
          <Icon name={visible[key] ? "eye-off" : "eye"} />
        </button>
      </div>
      {help && (
        <p className="field-help" id={`reset-${key}-help`}>
          {tr(help)}
        </p>
      )}
      <p className="field-error" id={`reset-${key}-error`} role="alert">
        {tr(errors[key])}
      </p>
    </div>
  );

  return (
    <AuthLayout opening menuLogin>
      <a
        className="reset-back"
        href={loginHref}
        title={tr("Retour à la connexion")}
      >
        <Icon name="back" />
        <span className="sr-only">{tr("Retour à la connexion")}</span>
      </a>
      <h1 id="auth-title" tabIndex={-1} ref={title}>
        {tr(titles[step])}
      </h1>
      {intro && <p className="intro">{tr(intro)}</p>}

      {step === "request" && (
        <form noValidate onSubmit={request} aria-busy={busy}>
          <div className="field">
            <label htmlFor="reset-email">{tr("Adresse e-mail")}</label>
            <input
              id="reset-email"
              type="email"
              autoComplete="email"
              maxLength={120}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setErrors({});
              }}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby="reset-email-error"
              required
            />
            <p className="field-error" id="reset-email-error" role="alert">
              {tr(errors.email)}
            </p>
          </div>
          <button className="button submit" type="submit" disabled={busy}>
            {tr(busy ? "Envoi…" : "Recevoir un lien de réinitialisation")}
          </button>
        </form>
      )}

      {step === "sent" && (
        <>
          {mailDelivery ? <p>
            {tr("Si un compte correspond à")} <strong>{email.trim()}</strong>
            {tr(
              ", un lien vient de lui être envoyé. Il est valable une heure et ne fonctionne qu’une fois. Pensez à vérifier vos courriers indésirables.",
            )}
          </p> : <p>{tr("Aucun e-mail n’est envoyé dans cet environnement. Contactez l’administration pour récupérer l’accès à votre compte existant.")}</p>}
          <button
            type="button"
            className="text-button"
            onClick={() => show("request")}
          >
            {tr("Utiliser une autre adresse")}
          </button>
        </>
      )}

      {step === "new" && (
        <form noValidate onSubmit={choose} aria-busy={busy}>
          {passwordField("password", "Nouveau mot de passe", PASSWORD_RULE)}
          {passwordField("confirm", "Confirmer le nouveau mot de passe")}
          <button type="submit" className="button submit" disabled={busy}>
            {tr(busy ? "Enregistrement…" : "Valider le nouveau mot de passe")}
          </button>
        </form>
      )}

      {step === "unavailable" && (
        <>
          <p>
            {tr(
              "Ce lien a expiré, a déjà servi ou est incomplet. Demandez un nouveau lien pour continuer.",
            )}
          </p>
          <a className="button submit" href={requestHref}>
            {tr("Demander un nouveau lien")}
          </a>
        </>
      )}

      {step === "success" && (
        <>
          <p>
            {tr(
              "Votre mot de passe a été modifié et vos sessions ouvertes ont été fermées. Connectez-vous avec votre nouveau mot de passe.",
            )}
          </p>
          <a className="button submit" href={loginHref}>
            {tr("Se connecter")}
          </a>
        </>
      )}
    </AuthLayout>
  );
}
