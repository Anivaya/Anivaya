import { useState } from "react";
import { useHomeText } from "../../shared/i18n/HomeLocale.tsx";
import Icon from "../../shared/ui/Icon.tsx";
import MeetingSearchFields from "./MeetingSearchFields.tsx";
import { emptyMeetingFilters, meetingRoute } from "./profiles.ts";

/**
 * Section de l’accueil qui ouvre l’espace Rencontres. Sans session, les critères
 * passent par la connexion (#connexion/rencontres/?…) et sont repris ensuite.
 */
export default function MeetingHome({ connected }: { connected: boolean }) {
  const t = useHomeText();
  const [filters, setFilters] = useState(emptyMeetingFilters);
  return (
    <section
      className="section meeting-home"
      id="rencontres-animaux"
      aria-labelledby="meeting-home-title"
    >
      <div className="wrap">
        <div className="meeting-home-intro">
          <div>
            <h2 id="meeting-home-title">
              {t("Une belle rencontre commence ici.")}
            </h2>
            <p>
              {t(
                "Un partenaire pour votre animal, un échange entre propriétaires. Découvrez notre espace de rencontres dédié aux projets de saillie.",
              )}
            </p>
          </div>
          <div className="meeting-home-mark" aria-hidden="true">
            <Icon name="paw" />
            <Icon name="heart" />
            <Icon name="paw" />
          </div>
        </div>
        <form
          className="meeting-search meeting-home-search"
          onSubmit={(event) => {
            event.preventDefault();
            window.location.hash = meetingRoute(
              filters,
              connected ? "rencontres" : "connexion/rencontres",
            );
          }}
        >
          <MeetingSearchFields value={filters} onChange={setFilters} />
          <button className="btn btn--primary" type="submit">
            <Icon name="search" />
            {t("Trouver un partenaire")}
          </button>
        </form>
        <p className="meeting-home-note">
          <strong>{t("Réservé aux offres Anivaya+ et Famille.")}</strong>{" "}
          {connected
            ? t("Retrouvez les profils dans votre espace particulier.")
            : t(
                "Connectez-vous ou créez un compte pour découvrir les profils. Vos critères seront conservés.",
              )}
        </p>
      </div>
    </section>
  );
}
