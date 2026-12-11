import { useState } from "react";
import type { ReactNode } from "react";
import type { AuthUser } from "../../../../shared/account.ts";
import type { Subscription } from "../../../../shared/offers.ts";
import { plans } from "../../../../shared/offers.ts";
import { money } from "./useOffers.ts";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import Modal from "../../shared/ui/Modal.tsx";
import Offers from "./Offers.tsx";
import { isPaid, useFreeOnly } from "./visibility.ts";

export function FreeOnlyToggle({ user }: { user?: AuthUser | null }) {
  const tr = useText();
  const [only, set] = useFreeOnly(user);
  if (isPaid(user)) return null;
  return (
    <label className="free-only-control">
      <input
        type="checkbox"
        checked={only}
        onChange={(event) => set(event.target.checked)}
      />
      <span>
        <strong>{tr("Gratuit uniquement")}</strong>
        <small>
          {tr(
            only
              ? "Les fonctionnalités payantes sont masquées."
              : "Voir aussi les fonctionnalités sur abonnement.",
          )}
        </small>
      </span>
    </label>
  );
}

/** Carte d’un service sur abonnement : ouverte pour l’abonné, grisée avec son offre sinon. */
export function PremiumFeature({
  user,
  title,
  family = false,
  href,
  children,
}: {
  user?: AuthUser | null;
  /** Nom du service, en français (clé de traduction). */
  title: string;
  family?: boolean;
  href: string;
  children: ReactNode;
}) {
  const tr = useText();
  const [only] = useFreeOnly(user);
  const [open, setOpen] = useState(false);
  const available = family ? user?.plan === "famille" : isPaid(user);
  if (only) return null;
  const needed = family
    ? "Abonnement Famille nécessaire"
    : "Abonnement Anivaya+ ou Famille nécessaire";
  return (
    <li
      className={
        "feature premium-feature" + (available ? "" : " premium-feature-locked")
      }
    >
      {children}
      <button
        type="button"
        className="premium-feature-open"
        aria-label={`${tr(title)} — ${tr(available ? "Ouvrir" : needed)}`}
        onClick={() => {
          if (available) location.hash = href;
          else setOpen(true);
        }}
      >
        <span>
          {tr(available ? "Ouvrir" : "Voir l’abonnement nécessaire")} →
        </span>
      </button>
      {open && (
        <Modal
          busy={false}
          onClose={() => setOpen(false)}
          labelledBy="premium-feature-title"
          className="premium-feature-dialog"
        >
          <span className="plan-tag">
            {tr(family ? "Famille" : "Anivaya+ · Famille")}
          </span>
          <h2 id="premium-feature-title">{tr(title)}</h2>
          <p>
            {tr(
              family
                ? "Cette fonctionnalité est incluse dans l’abonnement Famille. Votre offre actuelle ne permet pas de l’utiliser."
                : "Cette fonctionnalité est incluse dans les abonnements Anivaya+ et Famille. Votre offre actuelle ne permet pas de l’utiliser.",
            )}
          </p>
          <p>
            <strong>
              {tr("À partir de {0} / mois", [
                money(plans[family ? "famille" : "plus"].price),
              ])}
            </strong>
          </p>
          <a
            className="button"
            href={user ? "#abonnement" : "#accueil/tarifs"}
            onClick={() => setOpen(false)}
          >
            {tr("Découvrir les offres")}
          </a>
          <button
            type="button"
            className="premium-later"
            onClick={() => setOpen(false)}
          >
            {tr("Continuer avec mon accès actuel")}
          </button>
        </Modal>
      )}
    </li>
  );
}

/** Vue d’ensemble : l’abonnement du compte et les niveaux supérieurs. */
export function AccountFeatures({
  user,
  subscription,
  onChanged,
}: {
  user: AuthUser;
  subscription: Subscription | null;
  onChanged: () => Promise<void>;
}) {
  const tr = useText();
  const [only] = useFreeOnly(user);
  if (only) return null;
  return (
    <section
      className="account-paid-features"
      aria-labelledby="account-features-title"
    >
      <header>
        <div>
          <h2 id="account-features-title">
            {tr("Votre abonnement et ses services")}
          </h2>
          <p>
            {tr(
              "Chaque niveau comprend tous les services des offres précédentes.",
            )}
          </p>
        </div>
        <a href="#abonnement">{tr("Gérer mon abonnement")} →</a>
      </header>
      <Offers user={user} subscription={subscription} onChanged={onChanged} />
    </section>
  );
}
