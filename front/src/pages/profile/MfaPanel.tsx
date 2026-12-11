import { useText } from "../../shared/i18n/HomeLocale.tsx";
import { useEffect, useRef, useState } from "react";
import { request } from "../../shared/services/api.ts";
import { errorMessage } from "../../shared/types.ts";
import Modal from "../../shared/ui/Modal.tsx";
import Icon from "../../shared/ui/Icon.tsx";
import SubmissionForm, { Field } from "../../shared/forms/SubmissionForm.tsx";
interface Status {
  enabled: boolean;
  recoveryRemaining: number;
}
/**
 * Activation en trois étapes : mot de passe (`setup`), code de l’application (`verify`),
 * puis saisie d’un code de secours (`confirm`), qui active la protection.
 */
type Mode = "" | "setup" | "verify" | "confirm" | "renew" | "disable";
const steps: Mode[] = ["setup", "verify", "confirm"];

function download(codes: string[]) {
  const url = URL.createObjectURL(
      new Blob([codes.join("\n")], { type: "text/plain;charset=utf-8" }),
    ),
    link = document.createElement("a");
  link.href = url;
  link.download = "anivaya-codes-secours.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function MfaPanel() {
  const tr = useText();
  const [status, setStatus] = useState<Status | null>(null),
    [error, setError] = useState(""),
    [mode, setMode] = useState<Mode>(""),
    [busy, setBusy] = useState(false),
    [visible, setVisible] = useState(false),
    [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null),
    // Codes remis pendant l’activation, à confirmer ; puis codes renouvelés.
    [pending, setPending] = useState<string[]>([]),
    [codes, setCodes] = useState<string[]>([]),
    [notice, setNotice] = useState(""),
    [retry, setRetry] = useState(0);
  // Étape suivante décidée par la réponse du serveur.
  const next = useRef<Mode>("");
  useEffect(() => {
    const controller = new AbortController();
    request<Status>("/account/mfa", { signal: controller.signal })
      .then((s) => {
        if (!controller.signal.aborted) {
          setStatus(s);
          setError("");
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(errorMessage(e));
      });
    return () => controller.abort();
  }, [retry]);
  function open(action: Mode) {
    setMode(action);
    setSetup(null);
    setPending([]);
    setVisible(false);
    setCodes([]);
    setNotice("");
  }
  function close() {
    setMode("");
    setSetup(null);
    setPending([]);
  }
  const title = {
    "": "",
    setup: tr("Configurer la double authentification"),
    verify: tr("Associer votre application"),
    confirm: tr("Conservez vos codes de secours"),
    renew: tr("Renouveler les codes de secours"),
    disable: tr("Désactiver la double authentification"),
  }[mode];
  const description = {
    "": "",
    setup: tr(
      "Confirmez avec votre mot de passe actuel. La configuration expire après 10 minutes.",
    ),
    verify: tr(
      "Scannez ce QR dans votre application d’authentification, puis saisissez le code à 6 chiffres qu’elle affiche.",
    ),
    confirm: tr(
      "Ils sont affichés une seule fois et permettent de vous connecter sans votre application.",
    ),
    renew: tr(
      "Les anciens codes de secours seront invalidés. Vos autres sessions seront fermées.",
    ),
    disable: tr(
      "La connexion ne demandera plus de seconde vérification. Vos autres sessions seront fermées.",
    ),
  }[mode];
  const submitLabel = {
    "": "",
    setup: tr("Continuer"),
    verify: tr("Vérifier le code"),
    confirm: tr("Activer la double authentification"),
    renew: tr("Confirmer"),
    disable: tr("Confirmer"),
  }[mode];
  const step = steps.indexOf(mode) + 1;
  return (
    <section className="admin-panel mfa-panel">
      <h2>{tr("Double authentification")}</h2>
      <p>
        {tr(
          "Ajoutez un code de votre application d’authentification à chaque connexion.",
        )}
      </p>
      {error ? (
        <div role="alert">
          <p>{tr(error)}</p>
          <button
            className="button outline"
            onClick={() => setRetry((n) => n + 1)}
          >
            {tr("Réessayer")}
          </button>
        </div>
      ) : !status ? (
        <p role="status">{tr("Chargement de la sécurité…")}</p>
      ) : (
        <>
          <p>
            <span
              className={
                "admin-badge mfa-status" + (status.enabled ? " enabled" : "")
              }
            >
              {status.enabled ? tr("Activée") : tr("Désactivée")}
            </span>
            {status.enabled &&
              tr(" · {0} codes de secours disponibles", [
                status.recoveryRemaining,
              ])}
          </p>
          <div className="admin-dialog-actions">
            {status.enabled ? (
              <>
                <button
                  className="button outline"
                  onClick={() => open("renew")}
                >
                  {tr("Renouveler les codes de secours")}
                </button>
                <button
                  className="button outline"
                  onClick={() => open("disable")}
                >
                  {tr("Désactiver la double authentification")}
                </button>
              </>
            ) : (
              <button className="button outline" onClick={() => open("setup")}>
                {tr("Configurer la double authentification")}
              </button>
            )}
          </div>
        </>
      )}
      <p className="mfa-notice" role="status">
        {notice}
      </p>
      {!!codes.length && (
        <div className="admin-proof" role="status">
          <h3>{tr("Conservez vos codes de secours")}</h3>
          <p>
            {tr(
              "Ils sont affichés une seule fois. Chaque code peut être utilisé une seule fois.",
            )}
          </p>
          <pre>{codes.join("\n")}</pre>
          <button className="button outline" onClick={() => download(codes)}>
            {tr("Télécharger les codes")}
          </button>
          <button className="button outline" onClick={() => setCodes([])}>
            {tr("J’ai conservé mes codes")}
          </button>
        </div>
      )}
      {mode && (
        <Modal busy={busy} onClose={close} className="admin-dialog mfa-dialog">
          {step > 0 && (
            <p className="mfa-step">
              {tr("Étape {0} sur {1}", [step, steps.length])}
            </p>
          )}
          <SubmissionForm
            key={mode}
            title={title}
            description={description}
            submitLabel={submitLabel}
            danger={mode === "disable"}
            busy={busy}
            setBusy={setBusy}
            onClose={close}
            onSaved={async () => {
              if (next.current) {
                setMode(next.current);
                return;
              }
              const activated = mode === "confirm";
              close();
              setRetry((n) => n + 1);
              if (activated)
                setNotice(
                  tr(
                    "La double authentification est activée. Un code vous sera demandé à chaque connexion.",
                  ),
                );
            }}
            onSubmit={async (values) => {
              next.current = "";
              const result = await request<{
                secret?: string;
                qr?: string;
                codes?: string[];
              }>("/account/mfa", {
                method: "POST",
                body: JSON.stringify({ ...values, action: mode }),
              });
              if (mode === "setup" && result.qr && result.secret) {
                setSetup({ qr: result.qr, secret: result.secret });
                next.current = "verify";
              } else if (mode === "verify" && result.codes?.length) {
                setPending(result.codes);
                next.current = "confirm";
              } else if (mode === "renew" && result.codes)
                setCodes(result.codes);
            }}
          >
            {({ error, invalid }) => (
              <>
                {mode === "verify" && setup && (
                  <div className="mfa-setup">
                    <img
                      src={setup.qr}
                      width="200"
                      height="200"
                      alt={tr(
                        "QR de configuration de votre application d’authentification",
                      )}
                    />
                    <details>
                      <summary className="toggle-summary">
                        {tr("Configurer sans QR")}
                      </summary>
                      <code>{setup.secret}</code>
                    </details>
                  </div>
                )}
                {mode === "confirm" && (
                  <div className="mfa-codes">
                    <pre>{pending.join("\n")}</pre>
                    <button
                      className="button outline"
                      type="button"
                      onClick={() => download(pending)}
                    >
                      {tr("Télécharger les codes")}
                    </button>
                  </div>
                )}
                {["setup", "renew", "disable"].includes(mode) && (
                  <Field
                    name="password"
                    label={tr("Mot de passe actuel")}
                    error={error}
                  >
                    <div className="password-field">
                      <input
                        id="password"
                        name="password"
                        type={visible ? "text" : "password"}
                        autoComplete="current-password"
                        {...invalid("password")}
                      />
                      <button
                        className="password-toggle"
                        type="button"
                        aria-label={
                          visible
                            ? tr("Masquer le mot de passe")
                            : tr("Afficher le mot de passe")
                        }
                        aria-pressed={visible}
                        onClick={() => setVisible(!visible)}
                      >
                        <Icon name={visible ? "eye-off" : "eye"} />
                      </button>
                    </div>
                  </Field>
                )}
                {mode === "verify" && (
                  <Field
                    name="mfaCode"
                    label={tr("Code de vérification")}
                    error={error}
                  >
                    <input
                      id="mfaCode"
                      name="mfaCode"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="000000"
                      maxLength={7}
                      {...invalid("mfaCode")}
                    />
                  </Field>
                )}
                {mode === "confirm" && (
                  <Field
                    name="mfaCode"
                    label={tr("Code de secours")}
                    error={error}
                  >
                    <input
                      id="mfaCode"
                      name="mfaCode"
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      maxLength={32}
                      aria-describedby={
                        invalid("mfaCode")["aria-describedby"] ?? "mfaCode-help"
                      }
                      aria-invalid={invalid("mfaCode")["aria-invalid"]}
                    />
                    <p className="field-help" id="mfaCode-help">
                      {tr(
                        "Saisissez l’un des codes ci-dessus : la double authentification s’active aussitôt, et ce code reste utilisable.",
                      )}
                    </p>
                  </Field>
                )}
                {(mode === "renew" || mode === "disable") && (
                  <Field
                    name="mfaCode"
                    label={tr("Code de vérification ou code de secours")}
                    error={error}
                  >
                    <input
                      id="mfaCode"
                      name="mfaCode"
                      autoComplete="one-time-code"
                      maxLength={32}
                      {...invalid("mfaCode")}
                    />
                  </Field>
                )}
              </>
            )}
          </SubmissionForm>
        </Modal>
      )}
    </section>
  );
}
