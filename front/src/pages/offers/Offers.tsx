import { useState } from "react";
import type { CSSProperties } from "react";
import type { AuthUser } from "../../../../shared/account.ts";
import type { Plan, Subscription } from "../../../../shared/offers.ts";
import {
  planBenefits,
  planIds,
  planRank,
  plans,
} from "../../../../shared/offers.ts";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import { usePublicAvailability } from "../../shared/publicAvailability.ts";
import CancelPlan from "./CancelPlan.tsx";
import CheckoutDialog from "./CheckoutDialog.tsx";
import { codeFromHash, money } from "./useOffers.ts";

/**
 * Offres par niveau. Sur l’accueil, les trois niveaux côte à côte ; dans l’espace,
 * l’offre du compte, les niveaux supérieurs et les services déjà acquis.
 */
export default function Offers({
  user,
  subscription,
  publicView = false,
  onChanged,
}: {
  user?: AuthUser | null;
  /** Abonnement du compte connecté : prix réglé et ouverture des souscriptions. */
  subscription?: Subscription | null;
  publicView?: boolean;
  /** Après un changement d’offre : la session et l’abonnement sont relus. */
  onChanged?: () => Promise<void>;
}) {
  const tr = useText();
  const settings = usePublicAvailability();
  const checkout = subscription?.checkout ?? settings.checkout;
  const current = user?.plan ?? "gratuit";
  const visible = publicView
    ? planIds
    : planIds.filter((tier) => planRank[tier] >= planRank[current]);
  const [selected, setSelected] = useState<Plan | null>(null);
  const [code, setCode] = useState(codeFromHash);
  const [notice, setNotice] = useState("");
  /** Bouton d’une carte : selon la session et l’ouverture des souscriptions. */
  function action(tier: Plan) {
    if (!publicView && tier === current)
      return <span className="rank-current">{tr("Abonnement actuel")}</span>;
    if (!checkout)
      return user ? (
        <span className="rank-current rank-soon">
          {tr("Bientôt disponible")}
        </span>
      ) : settings.emailFormsAvailable ? (
        <a className="button" href="#accueil/inscription" data-plan={tier}>
          {tr("Rejoindre la liste d'attente")}
        </a>
      ) : null;
    if (!user)
      return (
        <a
          className="button"
          href={
            tier === "gratuit" ? "#inscription" : `#inscription/?plan=${tier}`
          }
        >
          {tr("Choisir {0}", [tr(plans[tier].name)])}
        </a>
      );
    return (
      <button
        type="button"
        className="button"
        disabled={planRank[tier] <= planRank[current]}
        onClick={() => {
          setSelected(tier);
          setNotice("");
        }}
      >
        {tr("Choisir {0}", [tr(plans[tier].name)])}
      </button>
    );
  }
  return (
    <section
      className={`offer-catalog ${publicView ? "is-public" : "is-account"} ${visible.length === 1 ? "single-tier" : ""}`}
      aria-label={tr("Abonnements Anivaya")}
    >
      {notice && (
        <p className="offer-notice" role="status">
          {tr(notice)}
        </p>
      )}
      <div
        className="offer-ranks"
        style={{ "--offer-columns": visible.length } as CSSProperties}
      >
        {visible.map((tier) => (
          <article className={`rank-card rank-${tier}`} key={tier}>
            <span className="rank-label">
              {tr("Niveau {0}", [planRank[tier] + 1])}
              {!publicView && tier === current ? ` · ${tr("Votre offre")}` : ""}
            </span>
            <h3>{tr(plans[tier].name)}</h3>
            <p className="rank-price">
              <strong>{money(plans[tier].price)}</strong> / {tr("mois")}
            </p>
            {tier !== "gratuit" && (
              <p className="rank-inherits">
                {tr("Tout {0}, plus :", [
                  tr(plans[planIds[planRank[tier] - 1]].name),
                ])}
              </p>
            )}
            <ul>
              {planBenefits[tier].map((text) => (
                <li key={text}>{tr(text)}</li>
              ))}
            </ul>
            {action(tier)}
          </article>
        ))}
      </div>
      {!publicView && (
        <aside className="current-services">
          <span className="plan-tag">{tr(plans[current].name)}</span>
          <h3>{tr("Vos services actuels")}</h3>
          <p>
            {tr(
              current === "gratuit"
                ? "Les services inclus dans votre accès gratuit."
                : "Tous les avantages des niveaux précédents sont inclus.",
            )}
          </p>
          {subscription && subscription.plan !== "gratuit" && (
            <p className="current-price">
              <strong>{money(subscription.total)}</strong> / {tr("mois")}
              {subscription.promo &&
                ` · ${tr("code {0} (−{1} %)", [subscription.promo.code, subscription.promo.percent])}`}
            </p>
          )}
          <ul>
            {planIds
              .filter((tier) => planRank[tier] <= planRank[current])
              .flatMap((tier) => planBenefits[tier])
              .map((text) => (
                <li key={text}>{tr(text)}</li>
              ))}
          </ul>
          {current !== "gratuit" && (
            <a href="#rencontres" className="button">
              {tr("Ouvrir Rencontres")}
            </a>
          )}
          {current !== "gratuit" && (
            <CancelPlan
              plan={current}
              className="cancel-plan"
              onCancelled={async () => {
                await onChanged?.();
                setNotice(
                  "Votre abonnement est résilié. Votre compte est repassé à l’offre gratuite.",
                );
              }}
            />
          )}
          {!checkout && current !== "famille" && (
            <p className="offer-closed-note">
              {tr("Les offres payantes ne sont pas encore ouvertes.")}
            </p>
          )}
        </aside>
      )}
      {selected && (
        <CheckoutDialog
          current={current}
          initialPlan={selected}
          initialCode={code}
          onClose={() => setSelected(null)}
          onActivated={async () => {
            setCode("");
            await onChanged?.();
          }}
        />
      )}
    </section>
  );
}
