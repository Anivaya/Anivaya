import { useState } from "react";
import type { Plan } from "../../../../shared/offers.ts";
import { planIds, planRank, plans } from "../../../../shared/offers.ts";
import { api } from "../../shared/services/api.ts";
import { errorMessage } from "../../shared/types.ts";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import Icon from "../../shared/ui/Icon.tsx";
import Modal from "../../shared/ui/Modal.tsx";
import { money, useQuote } from "./useOffers.ts";

/**
 * Souscription en trois étapes, sur le modèle de la réservation d’un professionnel :
 * offre, vérification avec paiement simulé (aucune carte, aucun prélèvement), confirmation.
 */
export default function CheckoutDialog({
  current,
  initialPlan,
  initialCode = "",
  onClose,
  onActivated,
}: {
  /** Offre actuelle du compte : seules les offres supérieures sont proposées. */
  current: Plan;
  initialPlan: Plan;
  initialCode?: string;
  onClose: () => void;
  /** À la fermeture après une souscription : la session et l’abonnement sont relus. */
  onActivated: () => Promise<void>;
}) {
  const tr = useText();
  const [step, setStep] = useState(1);
  const [plan, setPlan] = useState(initialPlan);
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { quote, error: issue, pending } = useQuote(plan, code);
  const choices = planIds.filter((tier) => planRank[tier] > planRank[current]);
  async function pay() {
    setBusy(true);
    setError("");
    try {
      await api.upgradeOffer({ plan, promoCode: code.trim() });
      setStep(3);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  async function close() {
    if (busy) return;
    if (step === 3) {
      setBusy(true);
      await onActivated().catch(() => {});
    }
    onClose();
  }
  return (
    <Modal
      className="directory-dialog offer-checkout"
      busy={busy}
      onClose={() => void close()}
    >
      <h2 id="action-title">
        {step === 3
          ? tr("Votre abonnement est actif")
          : tr("Passer à {0}", [tr(plans[plan].name)])}
      </h2>
      <p className="muted">{tr("Tous vos services actuels sont conservés.")}</p>
      <ol className="stepper">
        {["Offre", "Vérification", "Confirmation"].map((label, index) => (
          <li
            key={label}
            aria-current={step === index + 1 ? "step" : undefined}
          >
            {tr(label)}
          </li>
        ))}
      </ol>
      {step === 1 && (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending && !issue && quote) setStep(2);
          }}
        >
          <div className="form-grid">
            <div className="field full">
              <label htmlFor="checkout-plan">{tr("Abonnement mensuel")}</label>
              <select
                id="checkout-plan"
                value={plan}
                onChange={(event) => setPlan(event.target.value as Plan)}
              >
                {choices.map((tier) => (
                  <option key={tier} value={tier}>
                    {tr(plans[tier].name)} · {money(plans[tier].price)} /{" "}
                    {tr("mois")}
                  </option>
                ))}
              </select>
            </div>
            <div className="field full">
              <label htmlFor="upgrade-promo">
                {tr("Code promo (facultatif)")}
              </label>
              <input
                id="upgrade-promo"
                value={code}
                maxLength={32}
                autoCapitalize="characters"
                spellCheck={false}
                aria-invalid={!!issue || undefined}
                aria-describedby="upgrade-quote"
                onChange={(event) => setCode(event.target.value.toUpperCase())}
              />
              <p
                id="upgrade-quote"
                className={"field-help" + (issue ? " error" : "")}
                role="status"
              >
                {issue
                  ? tr(issue)
                  : pending
                    ? tr("Vérification du code…")
                    : quote?.promo &&
                      tr("Code {0} : −{1} %.", [
                        quote.promo.code,
                        quote.promo.percent,
                      ])}
              </p>
            </div>
          </div>
          <div className="total">
            <span>{tr("Total par mois")}</span>
            <strong>{quote ? money(quote.total) : "…"}</strong>
          </div>
          <div className="dialog-actions">
            <button
              type="button"
              className="button outline back cancel"
              onClick={() => void close()}
            >
              {tr("Annuler")}
            </button>
            <button className="button" disabled={pending || !!issue || !quote}>
              {tr("Continuer ")}
              <Icon name="arrow" />
            </button>
          </div>
        </form>
      )}
      {step === 2 && quote && (
        <>
          <dl className="detail-grid">
            <div>
              <dt>{tr("Offre")}</dt>
              <dd>{tr(plans[plan].name)}</dd>
            </div>
            <div>
              <dt>{tr("Facturation")}</dt>
              <dd>{tr("Mensuelle, résiliable à tout moment")}</dd>
            </div>
            <div>
              <dt>{tr("Tarif")}</dt>
              <dd>
                {money(quote.price)} / {tr("mois")}
              </dd>
            </div>
            <div>
              <dt>{tr("Code promo")}</dt>
              <dd>
                {quote.promo
                  ? `${quote.promo.code} (−${quote.promo.percent} %)`
                  : tr("Aucun")}
              </dd>
            </div>
          </dl>
          <div className="total">
            <span>{tr("Total par mois")}</span>
            <strong>{money(quote.total)}</strong>
          </div>
          <div className="payment-card">
            <Icon name="card" />
            <p>
              {tr("Paiement simulé")}
              <small>
                {tr(
                  "Aucune carte n’est demandée et aucun montant n’est prélevé.",
                )}
              </small>
            </p>
          </div>
          {error && (
            <p className="error" role="alert">
              {tr(error)}
            </p>
          )}
          <div className="dialog-actions">
            <button
              className="button outline back icon-back"
              disabled={busy}
              aria-label={tr("Revenir au choix de l’offre")}
              onClick={() => {
                setError("");
                setStep(1);
              }}
            >
              <Icon name="back" />
            </button>
            <button
              className="button"
              disabled={busy}
              onClick={() => void pay()}
            >
              {busy ? tr("Paiement…") : tr("Confirmer et payer")}
            </button>
          </div>
        </>
      )}
      {step === 3 && (
        <div className="confirmation">
          <Icon name="check" />
          <h3>{tr("C’est activé !")}</h3>
          <p>
            {tr("Votre offre {0} est active dès maintenant.", [
              tr(plans[plan].name),
            ])}
            <br />
            {quote && `${money(quote.total)} / ${tr("mois")}`}
          </p>
          <p className="muted">
            {tr(
              "Paiement simulé : aucun montant n’a été prélevé. Vous pouvez résilier depuis « Mon abonnement ».",
            )}
          </p>
          <div className="dialog-actions">
            <button
              className="button outline close-action"
              disabled={busy}
              onClick={() => void close()}
            >
              {tr("Fermer")}
            </button>
            <a
              className="button"
              href="#rencontres"
              onClick={() => void close()}
            >
              {tr("Ouvrir Rencontres")}
            </a>
          </div>
        </div>
      )}
    </Modal>
  );
}
