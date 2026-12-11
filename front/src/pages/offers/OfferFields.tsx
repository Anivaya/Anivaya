import { useState } from "react";
import type { ReactNode } from "react";
import type { AuthUser } from "../../../../shared/account.ts";
import type { Plan, Subscription } from "../../../../shared/offers.ts";
import { isPaidPlan, planIds, plans } from "../../../../shared/offers.ts";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import CheckoutDialog from "./CheckoutDialog.tsx";
import { money, useQuote } from "./useOffers.ts";

/** Choix de l’offre et du code promo, à l’inscription et sur l’écran d’accès à Rencontres. */
export function OfferFields({
  plan,
  code,
  onPlan,
  onCode,
  hidePromo = false,
  email = "",
}: {
  plan: Plan;
  code: string;
  onPlan: (value: Plan) => void;
  onCode: (value: string) => void;
  hidePromo?: boolean;
  email?: string;
}) {
  const tr = useText();
  const { quote, error, pending } = useQuote(
    plan,
    hidePromo ? "" : code,
    email,
  );
  return (
    <fieldset className="offer-box">
      <legend>{tr("Votre offre")}</legend>
      <label htmlFor="signup-plan">{tr("Abonnement mensuel")}</label>
      <select
        id="signup-plan"
        value={plan}
        onChange={(event) => onPlan(event.target.value as Plan)}
      >
        {planIds.map((id) => (
          <option key={id} value={id}>
            {tr(plans[id].name)} · {money(plans[id].price)} / {tr("mois")}
          </option>
        ))}
      </select>
      <p>{tr("Rencontres est inclus dans Anivaya+ et Famille.")}</p>
      {!hidePromo && (
        <>
          <label htmlFor="auth-promoCode">
            {tr("Code promo")} <span>{tr("(facultatif)")}</span>
          </label>
          <input
            id="auth-promoCode"
            value={code}
            maxLength={32}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!!error}
            aria-describedby="promo-result"
            onChange={(event) => onCode(event.target.value.toUpperCase())}
          />
        </>
      )}
      <div id="promo-result" role="status">
        {error
          ? tr(error)
          : pending
            ? tr("Vérification du code…")
            : quote && (
                <>
                  <strong>
                    {money(quote.total)}
                    {plan !== "gratuit" && ` / ${tr("mois")}`}
                  </strong>
                  {quote.promo && (
                    <p>
                      {tr(
                        "Code {0} : −{1} %. Puis {2} par mois tant que cet abonnement est actif.",
                        [
                          quote.promo.code,
                          quote.promo.percent,
                          money(quote.total),
                        ],
                      )}
                    </p>
                  )}
                  {plan !== "gratuit" && (
                    <small>
                      {tr(
                        "Aucun paiement n’est demandé pour le moment : l’offre est activée directement.",
                      )}
                    </small>
                  )}
                </>
              )}
      </div>
    </fieldset>
  );
}

/** Rencontres : ouvert aux offres payantes ; sinon, l’écran qui présente l’accès. */
export function PaidMeetings({
  user,
  subscription,
  onChanged,
  children,
}: {
  user: AuthUser;
  subscription: Subscription | null;
  onChanged: () => Promise<void>;
  children: ReactNode;
}) {
  const tr = useText();
  const [plan, setPlan] = useState<Plan>("plus");
  const [paying, setPaying] = useState(false);
  // La fenêtre de paiement reste ouverte sur sa confirmation, même une fois l’offre active.
  if (isPaidPlan(user.plan) && !paying) return <>{children}</>;
  const checkout = subscription?.checkout ?? false;
  return (
    <section className="offer-lock">
      <span className="plan-tag">{tr("Anivaya+ · Famille")}</span>
      <h1>{tr("De belles rencontres, avec votre offre payante.")}</h1>
      <p>
        {tr(
          "Découvrez les profils, enregistrez vos coups de cœur et échangez avec leurs propriétaires. Cette fonctionnalité est réservée aux abonnements Anivaya+ et Famille.",
        )}
      </p>
      {checkout ? (
        <>
          <OfferFields
            hidePromo
            plan={plan}
            code=""
            onPlan={setPlan}
            onCode={() => {}}
          />
          <button
            type="button"
            className="button"
            disabled={plan === "gratuit"}
            onClick={() => setPaying(true)}
          >
            {tr("Choisir cette offre")}
          </button>
          {paying && (
            <CheckoutDialog
              current={user.plan}
              initialPlan={plan}
              onClose={() => setPaying(false)}
              onActivated={onChanged}
            />
          )}
        </>
      ) : (
        subscription && (
          <p className="offer-closed-note">
            {tr("Les offres payantes ne sont pas encore ouvertes.")}
          </p>
        )
      )}
      <a href="#abonnement">{tr("Comparer les offres")}</a>
    </section>
  );
}
