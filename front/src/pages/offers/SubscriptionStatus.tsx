import type { Subscription } from "../../../../shared/offers.ts";
import { plans } from "../../../../shared/offers.ts";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import { uiLocale } from "../../shared/i18n/locale.ts";
import CancelPlan from "./CancelPlan.tsx";
import { money } from "./useOffers.ts";

/** Statut de l’abonnement dans la gestion de profil ; le détail reste dans « Mon abonnement ». */
export default function SubscriptionStatus({
  subscription,
  onChanged,
}: {
  subscription: Subscription | null;
  /** Après une résiliation : la session et l’abonnement sont relus. */
  onChanged?: () => Promise<void>;
}) {
  const tr = useText();
  const paid = !!subscription && subscription.plan !== "gratuit";
  const since =
    subscription?.since && !Number.isNaN(Date.parse(subscription.since))
      ? new Date(subscription.since).toLocaleDateString(uiLocale(), {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : "";
  return (
    <section className="profile-panel subscription-status">
      <div className="subscription-status-head">
        <h2>{tr("Votre abonnement")}</h2>
        {subscription && (
          <span className="subscription-state">{tr("Actif")}</span>
        )}
      </div>
      {!subscription ? (
        <p className="muted" role="status">
          {tr("Chargement de l’abonnement…")}
        </p>
      ) : (
        <>
          <dl className="subscription-facts">
            <div>
              <dt>{tr("Offre")}</dt>
              <dd>
                <span className={"plan-tag plan-" + subscription.plan}>
                  {tr(plans[subscription.plan].name)}
                </span>
              </dd>
            </div>
            <div>
              <dt>{tr("Tarif")}</dt>
              <dd>
                <strong>{money(subscription.total)}</strong> / {tr("mois")}
                {subscription.promo &&
                  ` · ${tr("code {0} (−{1} %)", [subscription.promo.code, subscription.promo.percent])}`}
              </dd>
            </div>
            {since && (
              <div>
                <dt>{tr("Depuis le")}</dt>
                <dd>{since}</dd>
              </div>
            )}
          </dl>
          <p className="muted">
            {paid
              ? tr("Renouvellement mensuel. Tous vos services sont inclus.")
              : subscription.checkout
                ? tr(
                    "Offre gratuite, sans engagement. Les offres Anivaya+ et Famille ajoutent Rencontres et d’autres services.",
                  )
                : tr(
                    "Offre gratuite, sans engagement. Les offres payantes ne sont pas encore ouvertes.",
                  )}
          </p>
          <div className="subscription-actions">
            <a className="button outline" href="#abonnement">
              {subscription.plan === "famille"
                ? tr("Voir mon abonnement")
                : tr("Voir les offres")}
            </a>
            {paid && onChanged && (
              <CancelPlan
                plan={subscription.plan}
                className="button outline danger-outline"
                onCancelled={onChanged}
              />
            )}
          </div>
        </>
      )}
    </section>
  );
}
