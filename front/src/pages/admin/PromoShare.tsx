import { useState } from "react";
import type { FormEvent } from "react";
import type { Promotion } from "../../../../shared/offers.ts";
import { api } from "../../shared/services/api.ts";
import { errorField, errorMessage } from "../../shared/types.ts";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import Modal from "../../shared/ui/Modal.tsx";

/** Valeur d’un champ « datetime-local » pour une date ISO, à l’heure du navigateur. */
function localValue(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

/** Diffusion d’un code dans les notifications : destinataires, date d’affichage et limite. */
export default function PromoShare({
  promo,
  onClose,
  onSaved,
}: {
  promo: Promotion;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const tr = useText();
  const [audience, setAudience] = useState<"all" | "user">(
    promo.audience || "all",
  );
  const [recipient, setRecipient] = useState(promo.recipient);
  const [limited, setLimited] = useState(!!promo.maxUses);
  const [limit, setLimit] = useState(promo.maxUses || 10);
  const [scheduled, setScheduled] = useState(
    () => !!promo.displayAt && new Date(promo.displayAt).getTime() > Date.now(),
  );
  const [displayAt, setDisplayAt] = useState(() => localValue(promo.displayAt));
  const [error, setError] = useState<{ text: string; field?: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const focus = (field?: string) =>
    document
      .getElementById(
        field === "displayAt" ? "promo-display-at" : "promo-recipient-email",
      )
      ?.focus();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (
      audience === "user" &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim())
    ) {
      setError({
        text: "Saisissez une adresse e-mail valide.",
        field: "recipient",
      });
      focus("recipient");
      return;
    }
    const date = scheduled && displayAt ? new Date(displayAt) : null;
    if (scheduled && (!date || Number.isNaN(date.getTime()))) {
      setError({
        text: "Choisissez une date et une heure futures.",
        field: "displayAt",
      });
      focus("displayAt");
      return;
    }
    setBusy(true);
    try {
      await api.sharePromotion(promo.id, {
        audience,
        recipient: audience === "user" ? recipient.trim() : "",
        maxUses: limited ? limit : null,
        ...(date ? { displayAt: date.toISOString() } : {}),
      });
      await onSaved();
      onClose();
    } catch (failure) {
      const field = errorField(failure);
      setError({ text: errorMessage(failure), field });
      setBusy(false);
      if (field === "recipient" || field === "displayAt") focus(field);
    }
  }
  return (
    <Modal
      busy={busy}
      onClose={onClose}
      labelledBy="share-promo-title"
      className="choose-plan-dialog"
    >
      <h2 id="share-promo-title">{tr("Partager {0}", [promo.code])}</h2>
      <p>
        {tr("Le code apparaîtra dans les notifications des destinataires.")}
      </p>
      <form noValidate onSubmit={submit}>
        <label>
          {tr("Destinataires")}
          <select
            value={audience}
            onChange={(event) => {
              setAudience(event.target.value as "all" | "user");
              setError(null);
            }}
          >
            <option value="all">
              {tr("Tous les utilisateurs particuliers")}
            </option>
            <option value="user">{tr("Un utilisateur en particulier")}</option>
          </select>
        </label>
        {audience === "user" && (
          <label htmlFor="promo-recipient-email">
            {tr("Adresse e-mail de l’utilisateur")}
            <input
              id="promo-recipient-email"
              type="email"
              autoComplete="off"
              placeholder={tr("Ex. : prenom@exemple.fr")}
              required
              value={recipient}
              aria-invalid={error?.field === "recipient"}
              aria-describedby="promo-share-error"
              onChange={(event) => {
                setRecipient(event.target.value);
                setError(null);
              }}
            />
          </label>
        )}
        <label>
          {tr("Afficher le code")}
          <select
            value={scheduled ? "scheduled" : "now"}
            onChange={(event) => {
              setScheduled(event.target.value === "scheduled");
              setError(null);
            }}
          >
            <option value="now">{tr("Immédiatement")}</option>
            <option value="scheduled">
              {tr("À une date et une heure précises")}
            </option>
          </select>
        </label>
        {scheduled && (
          <label htmlFor="promo-display-at">
            {tr("Date et heure d’affichage")}
            <input
              id="promo-display-at"
              type="datetime-local"
              value={displayAt}
              required
              aria-invalid={error?.field === "displayAt"}
              aria-describedby="promo-display-timezone promo-share-error"
              onChange={(event) => {
                setDisplayAt(event.target.value);
                setError(null);
              }}
            />
            <small id="promo-display-timezone">
              {tr(
                "Heure locale : {0}. Le code apparaîtra dans les notifications à partir de ce moment.",
                [timezone],
              )}
            </small>
          </label>
        )}
        <label>
          {tr("Nombre total d’utilisations")}
          <select
            value={limited ? "limited" : "unlimited"}
            onChange={(event) => setLimited(event.target.value === "limited")}
          >
            <option value="unlimited">{tr("Sans limite")}</option>
            <option value="limited">{tr("Nombre limité")}</option>
          </select>
        </label>
        {limited && (
          <label>
            {tr("Utilisations maximum")}
            <input
              type="number"
              min="1"
              step="1"
              required
              value={limit}
              onChange={(event) => setLimit(Number(event.target.value))}
            />
          </label>
        )}
        <p>
          <strong>{tr("Une seule utilisation par utilisateur")}</strong>
          {tr(", avec ou sans limite globale.")}{" "}
          {tr("{0} utilisation(s) déjà enregistrée(s).", [promo.uses])}
        </p>
        <p id="promo-share-error" role="alert">
          {error && tr(error.text)}
        </p>
        <div className="promo-actions">
          <button className="button" type="submit" disabled={busy}>
            {tr(scheduled ? "Programmer l’affichage" : "Publier le code")}
          </button>
          <button
            className="button outline cancel"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            {tr("Annuler")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
