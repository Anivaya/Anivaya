import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { CSSProperties, MouseEvent, PointerEvent } from "react";
import type { Animal } from "../../../../shared/models.ts";
import type { MeetingData } from "../../../../shared/meetings.ts";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import { api } from "../../shared/services/api.ts";
import { errorMessage } from "../../shared/types.ts";
import Icon from "../../shared/ui/Icon.tsx";
import MeetingSearchFields from "./MeetingSearchFields.tsx";
import {
  MeetingChat,
  MeetingListing,
  MeetingReport,
  MeetingPhoto,
} from "./MeetingDialogs.tsx";
import {
  emptyMeetingFilters,
  matchingProfiles,
  meetingAge,
  meetingBreeds,
  meetingRoute,
  parseMeetingFilters,
} from "./profiles.ts";
import type { MeetingFilters, MeetingProfile } from "./profiles.ts";

/** Message d’état annoncé sous la page ; `open` le transforme en lien vers un profil. */
type Notice = { text: string; values?: string[]; open?: string };
const EASE_OUT = "cubic-bezier(.16,1,.3,1)";
const reducedMotion = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Même effet que les cases à cocher et les favoris des Professionnels. */
function pulse(button: HTMLElement, on: boolean) {
  if (reducedMotion()) return;
  button.classList.remove("bool-on", "bool-off");
  void button.offsetWidth;
  button.classList.add(on ? "bool-on" : "bool-off");
  button.addEventListener(
    "animationend",
    () => button.classList.remove("bool-on", "bool-off"),
    { once: true },
  );
}

/** État vide d’une vue : une explication et une seule action pour repartir. */
function MeetingEmpty({
  title,
  message,
  button,
  onAction,
}: {
  title: string;
  message: string;
  button: string;
  onAction: () => void;
}) {
  const tr = useText();
  return (
    <section className="meeting-empty meeting-discovery-empty">
      <Icon name="paw" />
      <h2>{tr(title)}</h2>
      <p>{tr(message)}</p>
      <button type="button" className="button" onClick={onAction}>
        {tr(button)}
      </button>
    </section>
  );
}

/**
 * Rencontres pour saillies : découverte des annonces une à une, coups de cœur, critères et
 * fiche détaillée. Les annonces et les coups de cœur viennent de l’API ; « Discuter » ouvre
 * la discussion privée de la messagerie avec le propriétaire.
 */
export default function MeetingsPage({
  search,
  animals,
}: {
  search: string;
  /** Animaux de l’espace, pour proposer l’un d’eux. */
  animals: Animal[];
}) {
  const tr = useText();
  const root = useRef<HTMLDivElement>(null);
  const [filters, setFilters] = useState(() => parseMeetingFilters(search));
  const [data, setData] = useState<MeetingData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [listingOpen, setListingOpen] = useState(false);
  const [view, setView] = useState<"discover" | "favorites">("discover");
  const [selected, setSelected] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  /** Identifiants des profils déjà passés, dans l’ordre : « Précédent » retire le dernier. */
  const [history, setHistory] = useState<string[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [drag, setDrag] = useState(0);
  const [chat, setChat] = useState<MeetingProfile | null>(null);
  const [reported, setReported] = useState<MeetingProfile | null>(null);
  const [zoomed, setZoomed] = useState<MeetingProfile | null>(null);
  const gesture = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const returnTarget = useRef<Element | null>(null);
  const motion = useRef({
    token: 0,
    busy: false,
    direction: 0,
    animations: [] as Animation[],
    focus: null as string | null,
  });

  // Nouvelle recherche arrivée par l’adresse (accueil, lien, menu) : elle remplace les critères.
  const [appliedSearch, setAppliedSearch] = useState(search);
  if (appliedSearch !== search) {
    setAppliedSearch(search);
    setFilters(parseMeetingFilters(search));
    setHistory([]);
    setSelected(null);
    setNotice(null);
  }

  const reload = useCallback(async () => {
    try {
      setData(await api.meetings());
      setLoadError("");
    } catch (failure) {
      setLoadError(errorMessage(failure));
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    api
      .meetings(controller.signal)
      .then(setData)
      .catch((failure) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(failure));
      });
    // D’autres comptes ont pu publier ou retirer une annonce : on recharge au retour sur la page.
    const refresh = () => {
      if (document.visibilityState === "visible") void reload();
    };
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
    };
  }, [reload]);

  // Ses propres annonces se gèrent dans « Mon annonce », pas dans la découverte.
  const profiles = (data?.profiles ?? []).filter((item) => !item.mine);
  const listings = (data?.profiles ?? []).filter((item) => item.mine);
  const favorites = profiles
    .filter((item) => item.favorite)
    .map((item) => item.id);
  const matches = matchingProfiles(profiles, filters);
  const remaining = matches.filter((item) => !history.includes(item.id));
  const current = remaining[0];
  const profile = profiles.find((item) => item.id === selected);
  const saved = matches.filter((item) => item.favorite);
  const activeFilters = Object.values(filters).filter((value) =>
    value.trim(),
  ).length;
  const find = <T extends Element = HTMLElement>(selector: string) =>
    root.current?.querySelector<T>(selector) ?? null;

  function cancelProfileMotion() {
    const state = motion.current;
    state.token++;
    state.busy = false;
    state.direction = 0;
    state.animations.forEach((animation) => animation.cancel());
    state.animations = [];
  }
  function restoreProfileFocus() {
    const selector = motion.current.focus;
    if (!selector) return;
    (
      find(selector + ":not(:disabled)") ||
      find(".meeting-photo-nav:not(:disabled)")
    )?.focus({ preventScroll: true });
    motion.current.focus = null;
  }
  /** Place la photo juste sous l’en-tête, pour suivre un changement de profil sans défiler. */
  function alignProfilePhoto() {
    const photo =
      find(".meeting-story-photo") || find(".meeting-featured-photo");
    if (!photo) return;
    const header = document.querySelector<HTMLElement>("header.app-top");
    const style = header ? getComputedStyle(header) : null;
    const offset =
      header && style && ["sticky", "fixed"].includes(style.position)
        ? header.getBoundingClientRect().height +
          Math.max(0, parseFloat(style.top) || 0)
        : 0;
    window.scrollTo({
      top: Math.max(
        0,
        window.scrollY + photo.getBoundingClientRect().top - offset - 12,
      ),
      behavior: reducedMotion() ? "instant" : "smooth",
    });
  }
  /** Sortie du profil affiché, puis `apply` ; l’entrée du suivant se joue après le rendu. */
  function changeProfile(apply: () => void, direction: number) {
    const state = motion.current;
    if (state.busy) return;
    const active = document.activeElement;
    state.focus = active?.matches(".meeting-photo-next")
      ? ".meeting-photo-next"
      : active?.matches(".meeting-photo-previous")
        ? ".meeting-photo-previous"
        : null;
    const node =
      find(".meeting-story .meeting-detail-grid") || find(".meeting-featured");
    if (!node || reducedMotion()) {
      apply();
      requestAnimationFrame(() => {
        restoreProfileFocus();
        alignProfilePhoto();
      });
      return;
    }
    const token = ++state.token;
    state.busy = true;
    state.direction = direction;
    const exit = node.animate(
      [
        { opacity: 1, transform: "translateX(0)", filter: "blur(0px)" },
        {
          opacity: 0,
          transform: `translateX(${-direction * 22}px)`,
          filter: "blur(1.5px)",
        },
      ],
      { duration: 140, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" },
    );
    state.animations = [exit];
    exit.finished
      .then(() => {
        if (state.token === token) apply();
      })
      .catch(() => {});
  }
  useLayoutEffect(() => {
    const state = motion.current;
    if (!state.direction) return;
    const token = state.token,
      direction = state.direction;
    state.direction = 0;
    state.animations.forEach((animation) => animation.cancel());
    state.animations = [];
    const node =
      find(".meeting-story .meeting-detail-grid") ||
      find(".meeting-featured") ||
      find(".meeting-discovery-empty");
    if (!node) {
      state.busy = false;
      restoreProfileFocus();
      return;
    }
    if (!reducedMotion()) {
      state.animations.push(
        node.animate(
          [
            {
              opacity: 0,
              transform: `translateX(${direction * 28}px)`,
              filter: "blur(1px)",
            },
            { opacity: 1, transform: "translateX(0)", filter: "blur(0px)" },
          ],
          { duration: 340, easing: EASE_OUT, fill: "both" },
        ),
      );
      const image = node.querySelector("img");
      if (image)
        state.animations.push(
          image.animate(
            [{ transform: "scale(1.035)" }, { transform: "scale(1)" }],
            { duration: 440, easing: EASE_OUT },
          ),
        );
      node
        .querySelectorAll(
          ".meeting-featured-content > *, .meeting-story-intro > *",
        )
        .forEach((child, index) =>
          state.animations.push(
            child.animate(
              [
                { opacity: 0.3, transform: "translateY(7px)" },
                { opacity: 1, transform: "translateY(0)" },
              ],
              {
                duration: 280,
                delay: Math.min(index * 18, 90),
                easing: EASE_OUT,
                fill: "both",
              },
            ),
          ),
        );
    }
    restoreProfileFocus();
    alignProfilePhoto();
    void Promise.allSettled(
      state.animations.map((animation) => animation.finished),
    ).then(() => {
      if (state.token !== token) return;
      state.animations.forEach((animation) => animation.cancel());
      state.animations = [];
      state.busy = false;
    });
    // Rejoué à chaque changement de profil : les fonctions lisent le DOM du rendu courant.
  }, [current?.id, profile?.id]);
  useEffect(() => {
    const state = motion.current;
    return () => {
      state.token++;
      state.animations.forEach((animation) => animation.cancel());
    };
  }, []);

  function closeFilters() {
    setFiltersOpen(false);
    requestAnimationFrame(() =>
      find(".meeting-filter-toggle")?.focus({ preventScroll: true }),
    );
  }
  function updateFilters(value: MeetingFilters) {
    cancelProfileMotion();
    setFilters(value);
    setHistory([]);
    setNotice(null);
    // L’adresse suit les critères sans recharger la page ni empiler l’historique.
    window.history.replaceState(null, "", "#" + meetingRoute(value));
  }
  function toggleFavorite(
    item: MeetingProfile,
    event: MouseEvent<HTMLElement>,
  ) {
    const exists = item.favorite;
    const mark = (favorite: boolean) =>
      setData(
        (value) =>
          value && {
            ...value,
            profiles: value.profiles.map((other) =>
              other.id === item.id ? { ...other, favorite } : other,
            ),
          },
      );
    pulse(event.currentTarget, !exists);
    // Affiché tout de suite, puis enregistré ; en cas d’échec le cœur revient à son état.
    mark(!exists);
    setNotice({
      text: exists
        ? "{0} a été retiré de vos coups de cœur."
        : "{0} a rejoint vos coups de cœur.",
      values: [item.name],
    });
    api.setMeetingFavorite(item.id, !exists).catch((failure) => {
      mark(exists);
      setNotice({ text: errorMessage(failure) });
    });
  }
  function advance() {
    if (!current) return;
    changeProfile(() => {
      setHistory((list) => [...list, current.id]);
      setNotice({ text: "Découvrez le profil suivant." });
      setDrag(0);
    }, 1);
  }
  function undo() {
    if (!history.length) return;
    changeProfile(() => {
      setHistory((list) => list.slice(0, -1));
      setNotice(null);
      setDrag(0);
    }, -1);
  }
  /** Affiche un profil précis de la liste : ceux qui le précèdent passent dans l’historique. */
  function show(item: MeetingProfile, from: MeetingProfile) {
    const index = matches.findIndex((other) => other.id === item.id);
    changeProfile(
      () => {
        setHistory(matches.slice(0, index).map((other) => other.id));
        setNotice({
          text: "Découvrez {0}.",
          values: [item.name],
          open: item.id,
        });
        requestAnimationFrame(() =>
          document
            .getElementById("meeting-open-" + item.id)
            ?.focus({ preventScroll: true }),
        );
      },
      index > matches.findIndex((other) => other.id === from.id) ? 1 : -1,
    );
  }
  function openProfile(item: MeetingProfile) {
    cancelProfileMotion();
    returnTarget.current = document.activeElement;
    setNotice(null);
    setSelected(item.id);
    requestAnimationFrame(() => {
      document
        .getElementById("meeting-profile-title")
        ?.focus({ preventScroll: true });
      alignProfilePhoto();
    });
  }
  function closeProfile() {
    cancelProfileMotion();
    const opened = selected;
    setSelected(null);
    requestAnimationFrame(() => {
      const target = returnTarget.current;
      const fallback =
        document.getElementById("meeting-open-" + opened) ||
        document.getElementById("meeting-discover");
      (target?.id
        ? document.getElementById(target.id) || fallback
        : fallback
      )?.focus();
    });
  }

  /** Les contenus des annonces d’exemple sont traduits ; une annonce réelle reste telle qu’écrite. */
  const say = (item: MeetingProfile, text: string) =>
    item.example ? tr(text) : text;
  const age = (item: MeetingProfile) => {
    const value = meetingAge(item);
    return value ? tr(value[0], value[1]) : "";
  };
  const meta = (item: MeetingProfile) =>
    [tr(item.breed), tr(item.sex), age(item)].filter(Boolean).join(" · ");
  const photo = (item: MeetingProfile, detail: boolean) =>
    // Fiche sans photo : rien à agrandir, l’empreinte n’est pas un bouton.
    detail && !item.photo ? (
      <div className="meeting-photo-open">
        <span className="meeting-photo-missing">
          <Icon name="paw" />
        </span>
      </div>
    ) : (
      <button
        type="button"
        id={detail ? undefined : "meeting-open-" + item.id}
        className={detail ? "meeting-photo-open" : "meeting-card-photo"}
        aria-label={
          detail
            ? tr("Agrandir la photo de {0}", [item.name])
            : tr("Découvrir le profil de {0}", [item.name])
        }
        onClick={() => {
          if (suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          if (!detail) openProfile(item);
          else if (item.photo) setZoomed(item);
        }}
      >
        {item.photo ? (
          <img
            className={detail ? "meeting-detail-photo" : undefined}
            src={item.photo}
            alt={
              item.example
                ? tr("Photo d’illustration de {0}", [item.name])
                : tr("Photo de {0}", [item.name])
            }
            draggable={false}
          />
        ) : (
          <span className="meeting-photo-missing">
            <Icon name="paw" />
          </span>
        )}
      </button>
    );
  const heart = (item: MeetingProfile) => {
    const on = item.favorite;
    return (
      <button
        type="button"
        className="meeting-heart"
        aria-label={
          on
            ? tr("Retirer {0} des favoris", [item.name])
            : tr("Ajouter {0} aux favoris", [item.name])
        }
        aria-pressed={on}
        onClick={(event) => toggleFavorite(item, event)}
      >
        <Icon name="heart" />
      </button>
    );
  };
  const traits = (item: MeetingProfile) => (
    <div className="meeting-traits">
      {item.traits.map((trait) => (
        <span key={trait}>{say(item, trait)}</span>
      ))}
    </div>
  );
  const location = (item: MeetingProfile) => (
    <p className="meeting-location">
      <Icon name="pin" />
      {item.city}
    </p>
  );
  const actions = (item: MeetingProfile) => {
    const on = item.favorite;
    return (
      <div className="meeting-profile-actions">
        <button
          type="button"
          className="button outline meeting-profile-favorite"
          aria-pressed={on}
          onClick={(event) => toggleFavorite(item, event)}
        >
          <Icon name="heart" />
          {on ? tr("En favoris") : tr("Coup de cœur")}
        </button>
        <button
          type="button"
          className="button meeting-discussion"
          onClick={() => setChat(item)}
        >
          <Icon name="chat" />
          {tr("Discuter")}
        </button>
      </div>
    );
  };
  const owner = (item: MeetingProfile, full: boolean) => {
    const name = item.ownerName;
    return (
      <div className="meeting-owner">
        <span className="meeting-owner-avatar" aria-hidden="true">
          {name.slice(0, 1)}
        </span>
        <div>
          <strong>
            {full
              ? `${name} & ${item.name}`
              : tr("{0} vous présente {1}", [name, item.name])}
          </strong>
          <p>
            {full
              ? tr("Son humain, à {0}", [item.city])
              : tr("Une rencontre commence aussi entre propriétaires.")}
          </p>
        </div>
      </div>
    );
  };
  function profileView(item: MeetingProfile) {
    return (
      <section
        className="meeting-detail meeting-story"
        aria-labelledby="meeting-profile-title"
      >
        <div className="meeting-detail-grid">
          <div className="meeting-story-photo">
            {photo(item, true)}
            {heart(item)}
          </div>
          <div className="meeting-story-intro">
            <div className="meeting-profile-heading">
              <h2 id="meeting-profile-title" tabIndex={-1}>
                {item.name}
              </h2>
              {location(item)}
            </div>
            <p className="meeting-story-meta">{meta(item)}</p>
            {traits(item)}
            {item.intro && (
              <p className="meeting-personality-quote">
                « {say(item, item.intro)} »
              </p>
            )}
            {actions(item)}
            {item.loves.length > 0 && (
              <div className="meeting-story-loves">
                <h3>{tr("Mes petits bonheurs")}</h3>
                <ul>
                  {item.loves.map((love) => (
                    <li key={love}>
                      <Icon name="paw" />
                      {say(item, love)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {owner(item, true)}
          </div>
        </div>
        <div className="meeting-story-bottom">
          {item.note && (
            <section className="meeting-owner-note">
              <h3>{tr("Un mot de {0}", [item.ownerName])}</h3>
              <blockquote>{say(item, item.note)}</blockquote>
              <p>
                {tr("{0}, propriétaire de {1}", [item.ownerName, item.name])}
              </p>
            </section>
          )}
          <section className="meeting-story-project">
            <h3>{tr("Leur envie de rencontre")}</h3>
            <p>{say(item, item.description)}</p>
            <button
              type="button"
              className="meeting-text-link"
              onClick={() => setChat(item)}
            >
              {tr("Faire connaissance avec {0}", [item.ownerName])}
              <Icon name="arrow" />
            </button>
          </section>
        </div>
        {/* Discret, en fin de fiche : le signalement part à l’équipe de modération. */}
        <button
          type="button"
          className="meeting-report-link"
          onClick={() => setReported(item)}
        >
          <Icon name="flag" />
          {tr("Signaler cette annonce")}
        </button>
      </section>
    );
  }

  /** Glissement horizontal de la photo : suivant vers la gauche, précédent vers la droite. */
  const swipe = {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      if (
        (event.target as Element).closest(
          ".meeting-heart,.meeting-photo-nav",
        ) ||
        event.button !== 0
      )
        return;
      suppressClick.current = false;
      gesture.current = { x: event.clientX, y: event.clientY };
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      const start = gesture.current;
      if (!start) return;
      const dx = event.clientX - start.x,
        dy = event.clientY - start.y;
      if (Math.abs(dy) > 35 && Math.abs(dy) > Math.abs(dx)) {
        gesture.current = null;
        setDrag(0);
        return;
      }
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag(Math.max(-120, Math.min(120, dx)));
      }
    },
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
      const start = gesture.current;
      gesture.current = null;
      if (!start) return;
      const dx = event.clientX - start.x,
        dy = event.clientY - start.y;
      setDrag(0);
      if (Math.abs(dx) > 75 && Math.abs(dx) > Math.abs(dy)) {
        suppressClick.current = true;
        if (dx < 0) advance();
        else undo();
      }
    },
    onPointerCancel: () => {
      gesture.current = null;
      setDrag(0);
    },
  };

  function discovery(item: MeetingProfile) {
    const upcoming = remaining.slice(1, 4);
    const index = matches.findIndex((other) => other.id === item.id);
    return (
      <section
        className="meeting-discovery"
        aria-label={tr("Découverte des animaux")}
      >
        <article key={item.id} className="meeting-featured">
          <div
            className="meeting-featured-photo"
            style={{ "--meeting-offset": drag / 6 + "px" } as CSSProperties}
            {...swipe}
          >
            {photo(item, false)}
            {heart(item)}
            <button
              type="button"
              className="meeting-photo-nav meeting-photo-previous"
              disabled={index <= 0}
              aria-label={tr("Profil précédent")}
              onClick={undo}
            >
              <Icon name="back" />
            </button>
            <button
              type="button"
              className="meeting-photo-nav meeting-photo-next"
              disabled={index < 0 || index >= matches.length - 1}
              aria-label={tr("Profil suivant")}
              onClick={advance}
            >
              <Icon name="arrow" />
            </button>
          </div>
          <div className="meeting-featured-content">
            <div className="meeting-featured-heading">
              <h2>{item.name}</h2>
              {location(item)}
            </div>
            <p className="meeting-featured-meta">{meta(item)}</p>
            {traits(item)}
            {item.intro && (
              <p className="meeting-personality-quote">
                {say(item, item.intro)}
              </p>
            )}
            {item.loves.length > 0 && (
              <div className="meeting-featured-loves">
                <h3>{tr("Ce qui fait son bonheur")}</h3>
                <ul className="meeting-pleasures">
                  {item.loves.map((love) => (
                    <li key={love}>
                      <Icon name="paw" />
                      {say(item, love)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {owner(item, false)}
            {actions(item)}
            <button
              type="button"
              id={"meeting-story-open-" + item.id}
              className="meeting-text-link meeting-story-link"
              onClick={() => openProfile(item)}
            >
              {tr("Découvrir son histoire")}
              <Icon name="arrow" />
            </button>
          </div>
        </article>
        <nav
          className="meeting-browse-nav"
          aria-label={tr("Parcourir les animaux")}
        >
          <button
            type="button"
            className="meeting-browse-button meeting-previous"
            disabled={!history.length}
            onClick={undo}
          >
            <Icon name="back" />
            {tr("Précédent")}
          </button>
          {activeFilters > 0 && (
            <p className="meeting-browse-count">
              <strong>
                {String(matches.length - remaining.length + 1).padStart(2, "0")}
              </strong>
              <span> / {String(matches.length).padStart(2, "0")}</span>
            </p>
          )}
          <button
            type="button"
            className="meeting-browse-button meeting-next"
            onClick={advance}
          >
            {tr("Suivant")}
            <Icon name="arrow" />
          </button>
        </nav>
        {upcoming.length > 0 && (
          <section
            className="meeting-upcoming"
            aria-label={tr("Prochaines rencontres")}
          >
            <div className="meeting-upcoming-heading">
              <h3>{tr("D’autres belles rencontres")}</h3>
              <p>{tr("À découvrir à votre rythme")}</p>
            </div>
            <div className="meeting-upcoming-list">
              {upcoming.map((animal) => (
                <button
                  type="button"
                  key={animal.id}
                  className="meeting-upcoming-item"
                  aria-label={tr("Afficher {0}", [animal.name])}
                  onClick={() => show(animal, item)}
                >
                  {animal.photo ? (
                    <img src={animal.photo} alt="" loading="lazy" />
                  ) : (
                    <span className="meeting-photo-missing">
                      <Icon name="paw" />
                    </span>
                  )}
                  <span>
                    <strong>{animal.name}</strong>
                    <small>{tr(animal.breed)}</small>
                  </span>
                  <span className="meeting-upcoming-arrow" aria-hidden="true">
                    <Icon name="arrow" />
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </section>
    );
  }

  const criteria = activeFilters ? ` (${activeFilters})` : "";
  const summary = [
    filters.species ? tr(filters.species) : tr("Toutes les espèces"),
    filters.breed ? tr(filters.breed) : tr("Toutes les races"),
    filters.sex ? tr(filters.sex) : tr("Tous les sexes"),
    filters.city || tr("Toutes les villes"),
  ].join(" · ");
  const status = notice ? tr(notice.text, notice.values) : "";
  return (
    <div className="meetings-page meeting-social" ref={root}>
      <div className="welcome">
        <div>
          <h1>{tr("Rencontres")}</h1>
          <p>{tr("Découvrez leur caractère. Rencontrez leur humain.")}</p>
        </div>
        {data && (
          <button
            type="button"
            className="button meeting-publish"
            onClick={() => setListingOpen(true)}
          >
            <Icon name="paw" />
            {listings.length ? tr("Mon annonce") : tr("Proposer mon animal")}
          </button>
        )}
      </div>
      <div className="meeting-context-row">
        {profile && (
          <button
            type="button"
            className="button outline meeting-back"
            aria-label={tr("Retour aux profils")}
            onClick={closeProfile}
          >
            <Icon name="back" />
          </button>
        )}
        <div className="meeting-demo">
          <Icon name="heart" />
          <p>
            <strong>{tr("Découvrez les rencontres pour saillies")}</strong>
            <br />
            {tr(
              "Coups de cœur enregistrés · Échanges par la messagerie · D’abord entre propriétaires.",
            )}
          </p>
        </div>
      </div>
      {!data ? (
        <section className="meeting-empty meeting-discovery-empty">
          <Icon name="paw" />
          {loadError ? (
            <>
              <h2>
                {tr("Les rencontres ne sont pas disponibles pour le moment.")}
              </h2>
              <p role="alert">{tr(loadError)}</p>
              <button
                type="button"
                className="button"
                onClick={() => void reload()}
              >
                {tr("Réessayer")}
              </button>
            </>
          ) : (
            <p role="status">{tr("Chargement…")}</p>
          )}
        </section>
      ) : profile ? (
        profileView(profile)
      ) : !profiles.length ? (
        <MeetingEmpty
          title="Les premières rencontres arrivent bientôt."
          message="Aucun autre animal n’est proposé pour le moment. Présentez le vôtre pour ouvrir le bal."
          button={listings.length ? "Mon annonce" : "Proposer mon animal"}
          onAction={() => setListingOpen(true)}
        />
      ) : (
        <>
          <div className="meeting-social-toolbar">
            <div
              className="meeting-view-switch"
              role="group"
              aria-label={tr("Afficher les profils")}
            >
              <button
                type="button"
                id="meeting-discover"
                aria-pressed={view === "discover"}
                onClick={() => {
                  cancelProfileMotion();
                  setView("discover");
                  setNotice(null);
                }}
              >
                <Icon name="paw" />
                {tr("Découvrir")}
              </button>
              <button
                type="button"
                className="meeting-favorite-filter"
                aria-pressed={view === "favorites"}
                onClick={() => {
                  cancelProfileMotion();
                  setView("favorites");
                  setNotice(null);
                }}
              >
                <Icon name="heart" />
                {tr("Coups de cœur")}
                <span className="meeting-saved-count">{favorites.length}</span>
              </button>
            </div>
            <button
              type="button"
              className="button outline meeting-filter-toggle"
              aria-label={tr("Mes critères") + criteria}
              aria-expanded={filtersOpen}
              aria-controls="meeting-filter-panel"
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <svg
                className="meeting-filter-icon"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M4 7h16M4 17h16" />
                <path className="meeting-filter-handle-top" d="M9 4v6" />
                <path className="meeting-filter-handle-bottom" d="M15 14v6" />
              </svg>
              <span className="meeting-filter-label-wide">
                {tr("Mes critères") + criteria}
              </span>
              <span className="meeting-filter-label-small">
                {tr("Critères") + criteria}
              </span>
            </button>
          </div>
          <div
            id="meeting-filter-panel"
            className={"meeting-filter-panel" + (filtersOpen ? " is-open" : "")}
            aria-hidden={!filtersOpen}
            inert={!filtersOpen}
          >
            <div className="meeting-filter-clip">
              <form
                className="meeting-search meeting-page-search"
                onSubmit={(event) => {
                  event.preventDefault();
                  closeFilters();
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Escape") return;
                  event.preventDefault();
                  closeFilters();
                }}
              >
                <MeetingSearchFields
                  value={filters}
                  onChange={updateFilters}
                  breeds={meetingBreeds(profiles, filters.species)}
                />
                <button
                  type="button"
                  className="button outline"
                  onClick={() => updateFilters(emptyMeetingFilters)}
                >
                  {tr("Réinitialiser")}
                </button>
              </form>
            </div>
          </div>
          <p className="meeting-filter-summary">{summary}</p>
          {view === "discover" ? (
            current ? (
              discovery(current)
            ) : matches.length ? (
              <MeetingEmpty
                title="Vous avez fait le tour des rencontres !"
                message="Vos coups de cœur vous attendent. Vous pouvez aussi revoir les profils ou changer vos critères."
                button="Revoir les profils"
                onAction={() => {
                  setHistory([]);
                  setNotice(null);
                }}
              />
            ) : (
              <MeetingEmpty
                title="La bonne rencontre se fait parfois attendre."
                message="Aucun profil ne correspond à ces critères. Essayez une autre ville ou élargissez votre recherche."
                button="Voir tous les profils"
                onAction={() => updateFilters(emptyMeetingFilters)}
              />
            )
          ) : saved.length ? (
            <section
              className="meeting-saved-section"
              aria-label={tr("Vos coups de cœur")}
            >
              <h2>{tr("Ceux qui vous ont fait craquer")}</h2>
              <p>
                {tr(
                  "Retrouvez-les ici et prenez le temps de faire connaissance.",
                )}
              </p>
              <div className="meeting-grid">
                {saved.map((item) => (
                  <article className="meeting-card" key={item.id}>
                    <div className="meeting-photo-wrap">
                      {photo(item, false)}
                      {heart(item)}
                    </div>
                    <div className="meeting-card-body">
                      <div className="meeting-card-title">
                        <h3>{item.name}</h3>
                        <span>{age(item)}</span>
                      </div>
                      <p className="meeting-meta">
                        {tr(item.breed)} · {tr(item.sex)}
                      </p>
                      {location(item)}
                      <button
                        type="button"
                        className="button outline"
                        onClick={() => openProfile(item)}
                      >
                        {tr("Retrouver {0}", [item.name])}
                        <Icon name="arrow" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : favorites.length ? (
            <MeetingEmpty
              title="Aucun coup de cœur pour ces critères"
              message="Vos favoris sont toujours là. Élargissez vos critères pour les retrouver."
              button="Effacer les critères"
              onAction={() => updateFilters(emptyMeetingFilters)}
            />
          ) : (
            <MeetingEmpty
              title="Votre premier coup de cœur vous attend"
              message="Un regard, une petite bouille… touchez le cœur d’un profil pour le garder près de vous."
              button="Découvrir les animaux"
              onAction={() => setView("discover")}
            />
          )}
        </>
      )}
      <p className="meeting-action-status" role="status" aria-live="polite">
        {!profile && current && notice?.open === current.id ? (
          <button
            type="button"
            id={"meeting-notice-open-" + current.id}
            className="meeting-text-link meeting-notice-link"
            onClick={() => openProfile(current)}
          >
            {status}
          </button>
        ) : (
          status
        )}
      </p>
      {chat && (
        <MeetingChat
          key={chat.id}
          profile={chat}
          onClose={() => setChat(null)}
        />
      )}
      {reported && (
        <MeetingReport
          key={reported.id}
          profile={reported}
          onSaved={() => setNotice({ text: "Signalement enregistré." })}
          onClose={() => setReported(null)}
        />
      )}
      {zoomed && (
        <MeetingPhoto profile={zoomed} onClose={() => setZoomed(null)} />
      )}
      {listingOpen && (
        <MeetingListing
          animals={animals}
          listings={listings}
          onSaved={async (text, name) => {
            await reload();
            setNotice({ text, values: [name] });
          }}
          onClose={() => setListingOpen(false)}
        />
      )}
    </div>
  );
}
