import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { PASSWORD_RULE, passwordProblem } from "../../../../shared/account.ts";
import Icon from "../../shared/ui/Icon.tsx";
import Modal from "../../shared/ui/Modal.tsx";
import { generatePassword } from "../../shared/utils/password.ts";
import { copyPassword } from "../../shared/utils/copyPassword.ts";
import type { AuthUser } from "../../../../shared/account.ts";
import type { InvitationPreview } from "../../../../shared/admin.ts";
import { AuthLayout } from "./AuthPage.tsx";
import { api } from "../../shared/services/api.ts";
import { errorMessage } from "../../shared/types.ts";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import { usePublicAvailability } from "../../shared/publicAvailability.ts";

/**
 * Lien d’invitation d’équipe. La page lit d’abord l’invitation (adresse invitée et rôle),
 * puis propose seulement l’action possible : se connecter ou créer son compte avec cette
 * adresse, changer de compte si la session ouverte est une autre adresse, ou confirmer.
 */
export default function InvitationPage({ token, user, onAccepted, onLogout }: {
  token: string;
  user: AuthUser | null;
  onAccepted: (user: AuthUser) => void;
  onLogout: () => Promise<void>;
}) {
  const tr = useText();
  const { mailDelivery } = usePublicAvailability();
  const valid = /^[a-f0-9]{64}$/.test(token);
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [loading, setLoading] = useState(valid);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Création du compte directement depuis l’invitation (adresse invitée imposée).
  // Un mot de passe est généré et pré-rempli d’emblée ; la personne peut saisir le sien.
  const [initialPassword] = useState(generatePassword);
  const [account, setAccount] = useState({ name: "", password: initialPassword, confirmPassword: initialPassword });
  const [visible, setVisible] = useState(true);
  // Compte créé : la fenêtre montre le mot de passe à conserver avant d’entrer dans l’espace.
  const [created, setCreated] = useState<{ user: AuthUser; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [acceptError, setAcceptError] = useState("");
  const [field, setField] = useState<string | null>(null);

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    api.invitationPreview(token, controller.signal)
      .then(setPreview)
      .catch((failure) => {
        if (!controller.signal.aborted) setError(errorMessage(failure));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, valid]);

  const sameAccount = Boolean(
    user && preview && user.profile.email.trim().toLowerCase() === preview.email.toLowerCase(),
  );

  async function accept() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      onAccepted(await api.acceptInvitation(token));
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }
  async function createAccount(event: FormEvent) {
    event.preventDefault();
    if (busy || !preview) return;
    setError("");
    setField(null);
    const problem = !account.name.trim()
      ? ["Indiquez votre nom affiché.", "name"]
      : passwordProblem(account.password)
        ? [passwordProblem(account.password)!, "password"]
        : account.password !== account.confirmPassword
          ? ["Les deux mots de passe ne correspondent pas.", "confirmPassword"]
          : null;
    if (problem) {
      setError(problem[0]);
      setField(problem[1]);
      document.getElementById("invite-" + problem[1])?.focus();
      return;
    }
    setBusy(true);
    try {
      const registered = await api.register({ ...account, email: preview.email });
      // Le compte est ouvert : l’invitation est confirmée dans la foulée.
      let member = registered;
      try {
        member = await api.acceptInvitation(token, false);
      } catch (failure) {
        // Conserver les identifiants même si l’ajout à l’équipe échoue.
        setAcceptError(errorMessage(failure));
      }
      setCreated({ user: member, password: account.password });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  async function retryInvitation() {
    if (busy || !created) return;
    setBusy(true);
    try {
      const member = await api.acceptInvitation(token, false);
      setCreated({ ...created, user: member });
      setAcceptError("");
    } catch (failure) {
      setAcceptError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  function switchAccount() {
    setBusy(true);
    setError("");
    void onLogout()
      // Sans compte pour l’adresse invitée, on revient au formulaire de création de cette page.
      .then(() => { window.location.hash = preview?.accountExists ? `connexion/invitation/${token}` : `invitation/${token}`; })
      .catch((failure) => setError(errorMessage(failure)))
      .finally(() => setBusy(false));
  }

  return <AuthLayout opening menuLogin>
    <h1 id="auth-title">{tr("Invitation à rejoindre l’équipe")}</h1>
    {!valid || (!loading && !preview) ? (
      <>
        <p role="alert">{tr(error || "Invitation invalide ou expirée.")}</p>
        <p>{tr("Demandez à l’administrateur de prolonger l’invitation : un nouveau lien vous sera transmis.")}</p>
        <div className="dialog-actions">
          <a className="button" href="#accueil">{tr("Retour à l’accueil")}</a>
        </div>
      </>
    ) : loading || !preview ? (
      <p role="status">{tr("Chargement…")}</p>
    ) : (
      <>
        <p>{tr("Vous êtes invité à rejoindre l’équipe Anivaya en tant que {0}.", [tr(preview.role)])}</p>
        <dl className="invitation-facts">
          <div><dt>{tr("Adresse invitée")}</dt><dd>{preview.email}</dd></div>
          {user && <div><dt>{tr("Connecté avec")}</dt><dd>{user.profile.email}</dd></div>}
        </dl>
        {error && <p className="error" role="alert">{tr(error)}</p>}
        {!user && preview.accountExists ? (
          <>
            <p>{tr("Un compte existe déjà avec cette adresse : connectez-vous avec le mot de passe de ce compte pour confirmer l’invitation.")}</p>
            <p className="muted">
              {tr(mailDelivery
                ? "Mot de passe oublié ? Utilisez « Mot de passe oublié » sur la page de connexion pour recevoir un lien."
                : "Aucun e-mail n’est envoyé dans cet environnement. Contactez l’administration pour récupérer l’accès à votre compte existant.")}
            </p>
            <div className="dialog-actions">
              <a className="button" href={`#connexion/invitation/${token}`}>{tr("Se connecter")}</a>
            </div>
          </>
        ) : !user ? (
          <form className="invitation-signup" noValidate onSubmit={createAccount} aria-busy={busy}>
            <h2>{tr("Créez votre compte")}</h2>
            <div className="field">
              <label htmlFor="invite-name">{tr("Nom affiché")}</label>
              <input id="invite-name" autoComplete="name" maxLength={120} required value={account.name}
                aria-invalid={field === "name" || undefined}
                onChange={(e) => setAccount({ ...account, name: e.target.value })} />
            </div>
            {(["password", "confirmPassword"] as const).map((name) => (
              <div className="field" key={name}>
                <label htmlFor={"invite-" + name}>{tr(name === "password" ? "Mot de passe" : "Confirmer le mot de passe")}</label>
                <div className="password-field">
                  <input id={"invite-" + name} type={visible ? "text" : "password"} autoComplete="new-password"
                    maxLength={256} required value={account[name]} aria-invalid={field === name || undefined}
                    onChange={(e) => {
                      const value = e.target.value;
                      const other = name === "password" ? "confirmPassword" : "password";
                      setAccount((current) => ({
                        ...current,
                        [name]: value,
                        ...(value === "" && current[other] === initialPassword ? { [other]: "" } : {}),
                      }));
                      setError("");
                      setField(null);
                    }} />
                  <button className="password-toggle" type="button" onClick={() => setVisible(!visible)}
                    aria-label={tr(visible ? "Masquer le mot de passe" : "Afficher le mot de passe")} aria-pressed={visible}>
                    <Icon name={visible ? "eye-off" : "eye"} />
                  </button>
                </div>
                {name === "password" && <>
                  <p className="field-help">{tr(PASSWORD_RULE)}</p>
                </>}
              </div>
            ))}
            <button className="button submit" type="submit" disabled={busy}>
              {tr(busy ? "Création du compte…" : "Créer mon compte et rejoindre l’équipe")}
            </button>
            <p className="invitation-alt">
              {tr("Vous avez déjà un compte avec cette adresse ?")}{" "}
              <a href={`#connexion/invitation/${token}`}>{tr("Se connecter")}</a>
            </p>
          </form>
        ) : sameAccount ? (
          <button className="button submit" disabled={busy} onClick={() => void accept()}>
            {tr(busy ? "Enregistrement…" : "Confirmer l’invitation")}
          </button>
        ) : (
          <>
            <p className="invitation-warning" role="alert">
              {tr("Cette invitation est destinée à une autre adresse. Déconnectez-vous, puis connectez-vous ou créez un compte avec {0}.", [preview.email])}
            </p>
            <button className="button submit" disabled={busy} onClick={switchAccount}>
              {tr(busy ? "Déconnexion…" : "Changer de compte")}
            </button>
          </>
        )}
      </>
    )}
    {created && (
      <Modal onClose={() => onAccepted(created.user)} busy={busy} labelledBy="created-title" className="account-created">
        <h2 id="created-title">{tr("Votre compte est créé")}</h2>
        <p>{tr("Conservez ces identifiants : le mot de passe ne sera plus affiché. Vous pourrez le changer plus tard depuis votre profil.")}</p>
        <dl className="invitation-facts">
          <div><dt>{tr("Adresse e-mail")}</dt><dd>{created.user.profile.email}</dd></div>
        </dl>
        <label htmlFor="created-password">{tr("Mot de passe")}</label>
        <div className="generated-password__row">
          <input id="created-password" readOnly value={created.password} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="button outline" onClick={async () => {
            const success = await copyPassword(created.password, document.getElementById("created-password") as HTMLInputElement | null);
            setCopied(success);
            setCopyFailed(!success);
          }}>{tr(copied ? "Copié" : "Copier")}</button>
        </div>
        {copyFailed && <p role="status">{tr("Copie automatique indisponible. Sélectionnez le mot de passe et copiez-le manuellement.")}</p>}
        {acceptError && <p className="error" role="alert">
          {tr("Votre compte est créé, mais l’ajout à l’équipe a échoué.")}{" "}{tr(acceptError)}
        </p>}
        <div className="dialog-actions">
          {acceptError && <button type="button" className="button outline" disabled={busy} onClick={() => void retryInvitation()}>
            {tr("Réessayer")}
          </button>}
          <button type="button" className="button" disabled={busy} onClick={() => onAccepted(created.user)}>
            {tr(created.user.adminRole ? "Accéder à l’administration" : "Accéder à mon espace")}
          </button>
        </div>
      </Modal>
    )}
  </AuthLayout>;
}
