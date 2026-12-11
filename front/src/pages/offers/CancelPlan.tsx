import { useState } from "react";
import type { Plan } from "../../../../shared/offers.ts";
import { plans } from "../../../../shared/offers.ts";
import { api } from "../../shared/services/api.ts";
import { errorMessage } from "../../shared/types.ts";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import Modal from "../../shared/ui/Modal.tsx";

/** Bouton « Résilier l’abonnement » et sa confirmation, sur « Mon abonnement » et dans le profil. */
export default function CancelPlan({
  plan,
  className,
  onCancelled,
}: {
  plan: Plan;
  className: string;
  /** Après la résiliation : la session et l’abonnement sont relus. */
  onCancelled: () => Promise<void> | void;
}) {
  const tr = useText();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => {
    if (!busy) setOpen(false);
  };
  async function cancel() {
    setBusy(true);
    setError("");
    try {
      await api.cancelOffer();
      setOpen(false);
      await onCancelled();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        {tr("Résilier l’abonnement")}
      </button>
      {open && (
        <Modal
          busy={busy}
          onClose={close}
          labelledBy="cancel-plan-title"
          className="promo-delete-dialog cancel-plan-dialog"
        >
          <h2 id="cancel-plan-title">
            {tr("Résilier {0} ?", [tr(plans[plan].name)])}
          </h2>
          <p>
            {tr(
              "Votre compte repasse immédiatement à l’offre gratuite. Vous perdez l’accès à Rencontres et vos annonces sont retirées. Vos animaux, documents et rappels sont conservés.",
            )}
          </p>
          {error && (
            <p role="alert" className="promo-error">
              {tr(error)}
            </p>
          )}
          <div className="promo-actions">
            <button
              type="button"
              className="button danger"
              disabled={busy}
              onClick={() => void cancel()}
            >
              {tr(busy ? "Résiliation…" : "Résilier l’abonnement")}
            </button>
            <button
              type="button"
              className="button outline"
              disabled={busy}
              onClick={close}
            >
              {tr("Garder mon abonnement")}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
