import TabScroller from "../../shared/ui/TabScroller.tsx";
import { uiLocale } from "../../shared/i18n/locale.ts";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import EmptyState from "../../shared/ui/EmptyState.tsx";
import { useEffect, useRef, useState } from "react";
import type { Animal } from "../../../../shared/models.ts";
import type {
  Profile,
  Professional,
  DirectoryData,
  Booking,
} from "../../../../shared/account.ts";
import { api } from "../../shared/services/api.ts";
import { errorMessage } from "../../shared/types.ts";
import Icon from "../../shared/ui/Icon.tsx";
import Modal from "../../shared/ui/Modal.tsx";
import BookingDialog from "./BookingDialog.tsx";
import ReportDialog from "./ReportDialog.tsx";
import {
  addDays,
  fullDate,
  matches,
  money,
  parisNow,
} from "../../shared/utils/format.ts";
const noFilters = {
  q: "",
  category: "",
  city: "",
  species: "",
  favorite: false,
};
/** Icônes des métiers dont le nom diffère de celui de la bibliothèque. */
const icons: Record<string, string> = {
  medical: "medical",
  scissors: "scissors",
  house: "home",
  training: "training",
  leaf: "leaf",
  heart: "heart",
};
export default function DirectoryPage({
  animals,
  profile,
  reservations,
}: {
  animals: Animal[];
  profile: Profile;
  reservations: boolean;
}) {
  const tr = useText();
  const [data, setData] = useState<DirectoryData | null>(null),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0),
    [busy, setBusy] = useState<string | null>(null),
    // Favori qui vient de changer : même effet que les cases à cocher (bool-on / bool-off).
    [pulse, setPulse] = useState<{ id: string; on: boolean } | null>(null);
  const [report, setReport] = useState<Professional | null>(null);
  const favoriteRequests = useRef(new Set<string>());
  const [pendingFavorites, setPendingFavorites] = useState(new Set<string>());
  const [filters, setFilters] = useState(noFilters),
    [bookingFilters, setBookingFilters] = useState({
      period: "upcoming",
      animal: "",
      status: "",
    });
  const [view, setView] = useState<Professional | null>(null),
    [book, setBook] = useState<{
      professional: Professional;
      service?: number;
      booking?: Booking;
    } | null>(null),
    [detail, setDetail] = useState<Booking | null>(null),
    [cancel, setCancel] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api
      .directory(controller.signal)
      .then(setData)
      .catch((e) => {
        if (!controller.signal.aborted) setError(errorMessage(e));
      });
    return () => controller.abort();
  }, [retry]);
  async function reload() {
    setData(await api.directory());
  }
  async function favorite(p: Professional) {
    if (!data || favoriteRequests.current.has(p.id)) return;
    favoriteRequests.current.add(p.id);
    setPendingFavorites(new Set(favoriteRequests.current));
    const on = !data.favorites.includes(p.id);
    const updateFavorite = (selected: boolean) =>
      setData(
        (current) =>
          current && {
            ...current,
            favorites: selected
              ? [...current.favorites.filter((id) => id !== p.id), p.id]
              : current.favorites.filter((id) => id !== p.id),
          },
      );
    setError("");
    updateFavorite(on);
    setPulse({ id: p.id, on });
    try {
      await api.favorite(p.id, on);
    } catch (e) {
      updateFavorite(!on);
      setPulse((current) => (current?.id === p.id ? null : current));
      setError(errorMessage(e));
    } finally {
      favoriteRequests.current.delete(p.id);
      setPendingFavorites(new Set(favoriteRequests.current));
    }
  }
  async function cancelBooking() {
    if (!detail) return;
    setBusy(detail.id);
    try {
      const next = await api.changeBooking(detail.id, {
        status: "cancelled",
      });
      setDetail(next);
      setCancel(false);
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }
  // Une réservation devient « passée » sans recharger la page.
  const [now, setNow] = useState(parisNow);
  useEffect(() => {
    const timer = setInterval(() => setNow(parisNow()), 30000);
    return () => clearInterval(timer);
  }, []);
  const isPast = (b: Booking) => b.date + " " + b.time <= now;
  const professional = (id: string) =>
    data?.professionals.find((p) => p.id === id);
  const list =
    data?.professionals.filter(
      (p) =>
        matches(
          p.name + " " + p.intro + " " + p.category + " " + tr(p.category),
          filters.q,
        ) &&
        (!filters.category || p.category === filters.category) &&
        (!filters.city || p.city === filters.city) &&
        (!filters.species || p.species.includes(filters.species)) &&
        (!filters.favorite || data.favorites.includes(p.id)),
    ) ?? [];
  const bookings =
    data?.bookings
      .filter(
        (b) =>
          (bookingFilters.period === "all" ||
            (bookingFilters.period === "past" ? isPast(b) : !isPast(b))) &&
          (!bookingFilters.animal || b.animal === bookingFilters.animal) &&
          (!bookingFilters.status || b.status === bookingFilters.status),
      )
      .sort((a, b) =>
        bookingFilters.period === "upcoming"
          ? (a.date + a.time).localeCompare(b.date + b.time)
          : (b.date + b.time).localeCompare(a.date + a.time),
      ) ?? [];
  /** Disponibilité réelle : premier jour libre calculé par le serveur d’après les réservations. */
  const availability = (id: string) => {
    const next = data?.nextSlots?.[id];
    if (!data?.nextSlots) return tr("Créneaux disponibles à partir de demain");
    if (!next)
      return tr("Aucun créneau disponible dans les 60 prochains jours");
    return next === addDays(data.today, 1)
      ? tr("Créneaux disponibles à partir de demain")
      : tr("Prochain créneau disponible : {0}", [fullDate(next)]);
  };
  return (
    <section className="directory-page">
      <div className="welcome">
        <div>
          <h1>{tr("Les bonnes personnes, pour eux.")}</h1>
          <p>
            {tr(
              "Trouvez un professionnel pour les petits et les grands besoins de votre compagnon.",
            )}
          </p>
        </div>
      </div>
      <TabScroller aria-label={tr("Sections des professionnels")}>
        <a href="#annuaire" aria-current={!reservations ? "page" : undefined}>
          {tr("Annuaire des professionnels")}
        </a>
        <a
          href="#reservations"
          aria-current={reservations ? "page" : undefined}
        >
          {tr("Mes réservations (")}
          {data?.bookings.filter((b) => b.status === "confirmed" && !isPast(b))
            .length ?? 0}
          )
        </a>
      </TabScroller>

      {error && (
        <div className="empty" role="alert">
          <p>{tr(error)}</p>
          <button
            className="button outline"
            onClick={() => {
              setError("");
              setRetry((v) => v + 1);
            }}
          >
            {tr("Réessayer")}
          </button>
        </div>
      )}
      {!data && !error && (
        <p role="status">{tr("Chargement des professionnels…")}</p>
      )}
      {data && !reservations && (
        <>
          <div className="filters">
            <div className="field">
              <label htmlFor="pro-search">{tr("Un nom, un service…")}</label>
              <div className="search-box">
                <input
                  id="pro-search"
                  type="search"
                  placeholder={tr("Nom, spécialité…")}
                  value={filters.q}
                  onChange={(e) =>
                    setFilters({ ...filters, q: e.target.value })
                  }
                />
              </div>
            </div>
            {(["category", "city", "species"] as const).map((key, i) => (
              <div className="field" key={key}>
                <label htmlFor={"filter-" + key}>
                  {tr(["Métier", "Ville", "Pour mon animal"][i])}
                </label>
                <select
                  id={"filter-" + key}
                  value={filters[key]}
                  onChange={(e) =>
                    setFilters({ ...filters, [key]: e.target.value })
                  }
                >
                  <option value="">
                    {tr(
                      [
                        "Tous les métiers",
                        "Toutes les villes",
                        "Chien ou chat",
                      ][i],
                    )}
                  </option>
                  {[
                    ...new Set(
                      data.professionals.flatMap((p) =>
                        key === "species" ? p.species : p[key],
                      ),
                    ),
                  ].map((value) => (
                    <option key={value} value={value}>
                      {tr(value)}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <div className="results-head">
            {data.professionals.length > 0 && (
              <p aria-live="polite">
                {list.length}
                {tr(" professionnel")}
                {list.length !== 1 ? tr("s") : ""}
              </p>
            )}
            <label className="favorite-filter">
              <input
                type="checkbox"
                checked={filters.favorite}
                onChange={(e) =>
                  setFilters({ ...filters, favorite: e.target.checked })
                }
              />
              {tr("Mes favoris")}
            </label>
          </div>
          <div className="professional-grid">
            {list.map((p) => (
              <article className="pro-card" key={p.id}>
                <div className="pro-top">
                  {/* Icône, service et nom ouvrent la fiche ; le nom est le bouton accessible au clavier. */}
                  <span
                    className="profession-icon pro-open"
                    onClick={() => setView(p)}
                  >
                    <Icon name={icons[p.icon] || p.icon} />
                  </span>
                  {/* Nom de l’établissement, puis type de service, à droite de l’icône. */}
                  <div className="pro-heading">
                    <h3>
                      <button
                        type="button"
                        className="pro-title"
                        onClick={() => setView(p)}
                      >
                        {p.name}
                      </button>
                    </h3>
                    <p className="category pro-open" onClick={() => setView(p)}>
                      {tr(p.category)}
                    </p>
                  </div>
                  <button
                    className={
                      "icon-button" +
                      (pulse?.id === p.id
                        ? pulse.on
                          ? " bool-on"
                          : " bool-off"
                        : "")
                    }
                    onAnimationEnd={() =>
                      setPulse((current) =>
                        current?.id === p.id ? null : current,
                      )
                    }
                    aria-label={tr(
                      data.favorites.includes(p.id)
                        ? "Retirer des favoris : {0}"
                        : "Ajouter aux favoris : {0}",
                      [p.name],
                    )}
                    aria-pressed={data.favorites.includes(p.id)}
                    disabled={pendingFavorites.has(p.id)}
                    onClick={() => void favorite(p)}
                  >
                    <Icon name="heart" />
                  </button>
                </div>
                <div className="pro-body">
                  <p className="location">
                    <Icon name="pin" />
                    {p.district}
                  </p>
                  <p className="description">{p.intro}</p>
                  <div className="tags">
                    {p.fictional && (
                      <span className="tag">{tr("Professionnel fictif")}</span>
                    )}
                    {p.species.map((s) => (
                      <span key={s} className="tag">
                        {tr(s)}
                      </span>
                    ))}
                    <span className="tag">{tr(p.mode)}</span>
                  </div>
                  <div className="availability">{availability(p.id)}</div>
                  <div className="price-line">
                    <span>{tr("À partir de")}</span>
                    <strong>
                      {money(Math.min(...p.services.map((s) => s.price)))}
                    </strong>
                  </div>
                  <div className="card-actions">
                    <button
                      className="button outline"
                      onClick={() => setView(p)}
                    >
                      {tr("Voir la fiche")}
                    </button>
                    <button
                      className="button"
                      onClick={() => setBook({ professional: p })}
                    >
                      {tr("Réserver")}
                    </button>
                  </div>
                </div>
              </article>
            ))}
            {!list.length && (
              <EmptyState
                kind="people"
                className="empty"
                title={tr("Aucun professionnel à afficher")}
                description={tr(
                  "Les professionnels disponibles apparaîtront ici.",
                )}
                filtered={data.professionals.length > 0}
              />
            )}
          </div>
        </>
      )}
      {data && reservations && (
        <>
          <div className="filters booking-filters">
            <div className="field">
              <label htmlFor="period">{tr("Période")}</label>
              <select
                id="period"
                value={bookingFilters.period}
                onChange={(e) =>
                  setBookingFilters({
                    ...bookingFilters,
                    period: e.target.value,
                  })
                }
              >
                <option value="upcoming">{tr("À venir")}</option>
                <option value="past">{tr("Passées")}</option>
                <option value="all">{tr("Toutes les réservations")}</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="booking-animal">{tr("Animal")}</label>
              <select
                id="booking-animal"
                value={bookingFilters.animal}
                onChange={(e) =>
                  setBookingFilters({
                    ...bookingFilters,
                    animal: e.target.value,
                  })
                }
              >
                <option value="">{tr("Tous les animaux")}</option>
                {[
                  ...new Map([
                    ...animals.map((a) => [a.id, a.name] as const),
                    ...data.bookings.map(
                      (b) => [b.animal, b.animalName] as const,
                    ),
                  ]).entries(),
                ].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="status">{tr("Statut")}</label>
              <select
                id="status"
                value={bookingFilters.status}
                onChange={(e) =>
                  setBookingFilters({
                    ...bookingFilters,
                    status: e.target.value,
                  })
                }
              >
                <option value="">{tr("Tous les statuts")}</option>
                <option value="confirmed">{tr("Confirmées")}</option>
                <option value="cancelled">{tr("Annulées")}</option>
              </select>
            </div>
          </div>
          <div className="booking-list">
            {bookings.map((b) => {
              const p = professional(b.professional)!;
              return (
                <article className="booking-row" key={b.id}>
                  <div className="date-tile">
                    <strong>{Number(b.date.slice(-2))}</strong>
                    <small>
                      {new Date(b.date + "T12:00:00").toLocaleDateString(
                        uiLocale(),
                        { month: "short" },
                      )}
                    </small>
                  </div>
                  <div className="booking-summary">
                    <h3>{p.services[b.service].name}</h3>
                    <p>
                      {p.name} · {b.animalName}
                    </p>
                    <small>
                      {fullDate(b.date)}
                      {tr(" à ")}
                      {b.time} · {money(b.price)}
                    </small>
                  </div>
                  <div className="booking-tail">
                    <span className={"badge " + b.status}>
                      {b.status === "cancelled"
                        ? tr("Annulée")
                        : isPast(b)
                          ? tr("Passée")
                          : tr("Confirmée")}
                    </span>
                    <div>
                      <button
                        className="button outline"
                        onClick={() => {
                          setError("");
                          setDetail(b);
                          setCancel(false);
                        }}
                      >
                        {tr("Voir le détail")}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
            {!bookings.length && (
              <EmptyState
                kind="events"
                className="empty"
                title={tr("Aucune réservation à afficher")}
                description={tr(
                  "Vos rendez-vous apparaîtront ici après confirmation.",
                )}
                filtered={data.bookings.length > 0}
              />
            )}
          </div>
        </>
      )}
      {view && (
        <Modal
          className="directory-dialog"
          busy={false}
          onClose={() => setView(null)}
        >
          <div className="profile-heading">
            <span className="profession-icon">
              <Icon name={icons[view.icon] || view.icon} />
            </span>
            <div>
              <h2 id="action-title">{view.name}</h2>
              <p className="category">{tr(view.category)}</p>
              <p className="location">
                <Icon name="pin" />
                {view.city} · {view.district}
              </p>
            </div>
          </div>
          <p>{view.about}</p>
          {/* Ligne du statut : le drapeau « Signaler » à droite. */}
          <div className="status-line">
            <span className="admin-badge">
              {view.fictional
                ? tr("Professionnel fictif")
                : view.verification === "Validé"
                  ? tr("Dossier vérifié")
                  : tr("Vérification en cours")}
            </span>
            <button
              type="button"
              className="admin-icon-button is-danger report-icon"
              aria-label={tr("Signaler cette fiche")}
              title={tr("Signaler cette fiche")}
              onClick={() => {
                setReport(view);
                setView(null);
              }}
            >
              <Icon name="flag" />
            </button>
          </div>
          <dl className="detail-grid">
            <div>
              <dt>{tr("Adresse")}</dt>
              <dd>{view.address}</dd>
            </div>
            <div>
              <dt>{tr("Horaires")}</dt>
              <dd>{view.hours}</dd>
            </div>
          </dl>
          <h3>{tr("Prestations et tarifs")}</h3>
          {view.services.map((s, i) => (
            <div className="service-row" key={s.name}>
              <div>
                <strong>{s.name}</strong>
                <small>
                  {s.duration}
                  {tr(" min · ")}
                  {money(s.price)}
                </small>
              </div>
              <button
                className="button"
                onClick={() => {
                  setBook({ professional: view, service: i });
                  setView(null);
                }}
              >
                {tr("Choisir")}
              </button>
            </div>
          ))}
        </Modal>
      )}
      {report && (
        <ReportDialog
          id={report.id}
          name={report.name}
          onClose={() => setReport(null)}
        />
      )}
      {book && data && (
        <BookingDialog
          {...book}
          animals={animals}
          profile={profile}
          today={data.today}
          onClose={() => setBook(null)}
          onSaved={reload}
        />
      )}
      {detail && data && (
        <Modal
          className="directory-dialog"
          busy={busy === detail.id}
          onClose={() => setDetail(null)}
        >
          <h2 id="action-title">
            {cancel ? tr("Annuler le rendez-vous ?") : tr("Votre réservation")}
          </h2>
          <p>{professional(detail.professional)?.name}</p>
          <dl className="detail-grid">
            <div>
              <dt>{tr("Animal")}</dt>
              <dd>{detail.animalName}</dd>
            </div>
            <div>
              <dt>{tr("Rendez-vous")}</dt>
              <dd>
                {fullDate(detail.date)}
                {tr(" à ")}
                {detail.time}
              </dd>
            </div>
            <div>
              <dt>{tr("Statut")}</dt>
              <dd>
                {detail.status === "cancelled" ? tr("Annulé") : tr("Confirmé")}
              </dd>
            </div>
            <div>
              <dt>{tr("Tarif annoncé")}</dt>
              <dd>{money(detail.price)}</dd>
            </div>
            <div>
              <dt>{tr("Contact")}</dt>
              <dd>
                {detail.contactName}
                <br />
                {detail.email}
              </dd>
            </div>
            {detail.note && (
              <div>
                <dt>{tr("Votre message")}</dt>
                <dd>{detail.note}</dd>
              </div>
            )}
          </dl>
          {detail.status === "cancelled" && (
            <p className="muted">
              {tr(
                "Réservation annulée. Aucun paiement en ligne ni remboursement effectué.",
              )}
            </p>
          )}
          {cancel && (
            <p>
              {tr(
                "Le créneau sera libéré. Aucun remboursement en ligne n’est nécessaire. Cette action ne peut pas être annulée.",
              )}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {tr(error)}
            </p>
          )}
          <div className="dialog-actions">
            {cancel ? (
              <>
                <button
                  className="button outline"
                  disabled={!!busy}
                  onClick={() => setCancel(false)}
                >
                  {tr("Conserver")}
                </button>
                <button
                  className="button danger"
                  disabled={!!busy}
                  onClick={() => void cancelBooking()}
                >
                  {busy ? tr("Annulation…") : tr("Confirmer l’annulation")}
                </button>
              </>
            ) : (
              <>
                <button
                  className="button outline back close-action"
                  onClick={() => setDetail(null)}
                >
                  {tr("Fermer")}
                </button>
                {detail.status === "confirmed" && !isPast(detail) && (
                  <>
                    <button
                      className="button outline"
                      onClick={() => setCancel(true)}
                    >
                      {tr("Annuler le rendez-vous")}
                    </button>
                    <button
                      className="button"
                      onClick={() => {
                        setBook({
                          professional: professional(detail.professional)!,
                          booking: detail,
                        });
                        setDetail(null);
                      }}
                    >
                      {tr("Déplacer")}
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </Modal>
      )}
    </section>
  );
}
