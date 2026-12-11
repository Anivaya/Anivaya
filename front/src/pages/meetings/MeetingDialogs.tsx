import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { SocialData } from "../../../../shared/social.ts";
import { reportReasons } from "../../../../shared/social.ts";
import type { Animal } from "../../../../shared/models.ts";
import { meetingLimits } from "../../../../shared/meetings.ts";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import { api } from "../../shared/services/api.ts";
import { errorField, errorMessage } from "../../shared/types.ts";
import Icon from "../../shared/ui/Icon.tsx";
import Modal from "../../shared/ui/Modal.tsx";
import { socialHref } from "../communities/social.ts";
import type { MeetingProfile } from "./profiles.ts";

const REFRESH_MS = 5000;

/**
 * Discussion avec le propriétaire d’une annonce : c’est la discussion privée de la
 * messagerie des communautés, créée à l’envoi du premier message.
 */
export function MeetingChat({
  profile,
  onClose,
}: {
  profile: MeetingProfile;
  onClose: () => void;
}) {
  const tr = useText();
  const [data, setData] = useState<SocialData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);

  const reload = useCallback(async () => {
    try {
      setData(await api.social());
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }, []);
  useEffect(() => {
    input.current?.focus();
    const controller = new AbortController();
    api
      .social(controller.signal)
      .then(setData)
      .catch((failure) => {
        if (!controller.signal.aborted) setError(errorMessage(failure));
      });
    // Les réponses arrivent pendant que la fenêtre reste ouverte.
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, REFRESH_MS);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [reload]);

  const thread = data?.threads.find(
    (item) =>
      item.kind === "direct" &&
      item.members.length === 2 &&
      item.members.includes(profile.owner),
  );
  const messages = thread?.messages ?? [];
  const threadId = thread?.id;
  const unread = thread?.unread ?? 0;
  useEffect(() => {
    if (threadId && unread) void api.markThreadRead(threadId).catch(() => {});
  }, [threadId, unread]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages.length]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    const field = input.current;
    if (!message) {
      field?.setCustomValidity(tr("Écrivez un message pour continuer."));
      field?.reportValidity();
      return;
    }
    setBusy(true);
    setError("");
    try {
      const id = threadId ?? (await api.contactMeeting(profile.id)).thread;
      await api.sendMessage(id, { text: message });
      setText("");
      await reload();
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setBusy(false);
    field?.focus();
  }
  return (
    <Modal
      onClose={onClose}
      busy={busy}
      header={false}
      className="meeting-chat-dialog"
      labelledBy="meeting-chat-title"
    >
      <header className="meeting-chat-header">
        {profile.photo && <img src={profile.photo} alt="" />}
        <div>
          <h2 id="meeting-chat-title">
            {tr("Discussion · {0}", [profile.name])}
          </h2>
          <p>{profile.ownerName}</p>
        </div>
        <CloseButton label={tr("Fermer la discussion")} onClose={onClose} />
      </header>
      <p className="meeting-chat-note">
        {profile.example
          ? tr(
              "Profil d’exemple : son propriétaire fictif ne répondra pas. Vos messages restent dans votre messagerie.",
            )
          : tr(
              "Vos messages sont envoyés à {0}. Retrouvez cette discussion dans votre messagerie.",
              [profile.ownerName],
            )}
        {threadId && (
          <a
            className="meeting-text-link meeting-chat-link"
            href={socialHref("messagerie", threadId)}
          >
            {tr("Ouvrir dans la messagerie")}
            <Icon name="arrow" />
          </a>
        )}
      </p>
      <div
        className="meeting-chat-thread"
        role="log"
        aria-label={tr("Messages de la discussion")}
        aria-live="polite"
        ref={log}
      >
        {!messages.length && (
          <p className="meeting-chat-empty">
            {data || error ? tr("Commencez la discussion.") : tr("Chargement…")}
          </p>
        )}
        {messages.map((message) => (
          <p
            className={
              "meeting-chat-message" +
              (message.sender === data?.me ? "" : " is-theirs")
            }
            key={message.id}
          >
            {message.photo && (
              <img src={message.photo} alt={tr("Photo partagée")} />
            )}
            {message.text}
          </p>
        ))}
      </div>
      <form className="meeting-chat-form" onSubmit={submit} noValidate>
        <label htmlFor="meeting-chat-message">{tr("Votre message")}</label>
        <textarea
          id="meeting-chat-message"
          ref={input}
          maxLength={1000}
          required
          value={text}
          disabled={thread ? !thread.canSend : false}
          placeholder={tr("Bonjour, j’aimerais en savoir plus…")}
          onChange={(event) => {
            event.target.setCustomValidity("");
            setText(event.target.value);
          }}
        />
        <p className="social-error" role="alert">
          {tr(error)}
        </p>
        <button className="button" type="submit" disabled={busy}>
          <Icon name="send" />
          {tr("Envoyer")}
        </button>
      </form>
    </Modal>
  );
}

/** Photo du profil en grand : la fenêtre prend les proportions de l’image. */
export function MeetingPhoto({
  profile,
  onClose,
}: {
  profile: MeetingProfile;
  onClose: () => void;
}) {
  const tr = useText();
  return (
    <Modal
      onClose={onClose}
      busy={false}
      header={false}
      className="meeting-photo-dialog"
      labelledBy="meeting-photo-title"
    >
      <header>
        <h2 id="meeting-photo-title">{profile.name}</h2>
        <CloseButton label={tr("Fermer la photo")} onClose={onClose} />
      </header>
      {profile.photo && (
        <img
          className="meeting-full-photo"
          src={profile.photo}
          alt={tr("Photo de {0}", [profile.name])}
        />
      )}
    </Modal>
  );
}

/** Signalement d’une annonce : mêmes motifs et même file de modération que les communautés. */
export function MeetingReport({
  profile,
  onSaved,
  onClose,
}: {
  profile: MeetingProfile;
  onSaved: () => void;
  onClose: () => void;
}) {
  const tr = useText();
  const [reason, setReason] = useState<string>(reportReasons[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.reportMeeting(profile.id, reason);
      onSaved();
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }
  return (
    <Modal
      onClose={onClose}
      busy={busy}
      header={false}
      className="social-modal meeting-listing-dialog"
      labelledBy="meeting-report-title"
    >
      <div className="social-modal-heading">
        <h2 id="meeting-report-title">{tr("Signaler cette annonce")}</h2>
        <button
          type="button"
          className="close"
          aria-label={tr("Fermer la fenêtre")}
          disabled={busy}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <form noValidate onSubmit={submit}>
        <p className="social-copy meeting-listing-summary">
          {tr("Annonce de {0}, proposée par {1}.", [
            profile.name,
            profile.ownerName,
          ])}
        </p>
        <div className="field">
          <label htmlFor="meeting-report-reason">{tr("Motif")}</label>
          <select
            id="meeting-report-reason"
            value={reason}
            disabled={busy}
            onChange={(event) => setReason(event.target.value)}
          >
            {reportReasons.map((item) => (
              <option key={item} value={item}>
                {tr(item)}
              </option>
            ))}
          </select>
        </div>
        <p className="social-copy">
          {tr(
            "Le signalement est enregistré pour l’équipe de modération. Aucune notification n’est envoyée à la personne concernée.",
          )}
        </p>
        {error && (
          <p className="social-error" role="alert">
            {tr(error)}
          </p>
        )}
        <div className="dialog-actions">
          <button
            type="button"
            className="button outline cancel"
            disabled={busy}
            onClick={onClose}
          >
            {tr("Annuler")}
          </button>
          <button className="button" type="submit" disabled={busy}>
            {tr("Enregistrer le signalement")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Pourquoi un animal ne peut pas (encore) être proposé ; mêmes règles que l’API. */
function listingProblem(animal: Animal) {
  if (!["Mâle", "Femelle"].includes(animal.sex))
    return "Renseignez le sexe de votre animal dans son profil avant de le proposer.";
  if (!animal.breed.trim())
    return "Renseignez la race de votre animal dans son profil avant de le proposer.";
  if (animal.neutered === "Oui")
    return "Un animal stérilisé ne peut pas être proposé pour un projet de saillie.";
  return "";
}
const pieces = (value: string, separator: RegExp) =>
  value
    .split(separator)
    .map((item) => item.trim())
    .filter(Boolean);

/** Proposer un de ses animaux aux rencontres, modifier son annonce ou la retirer. */
export function MeetingListing({
  animals,
  listings,
  onSaved,
  onClose,
}: {
  animals: Animal[];
  /** Annonces déjà publiées par le compte. */
  listings: MeetingProfile[];
  onSaved: (notice: string, name: string) => Promise<void>;
  onClose: () => void;
}) {
  const tr = useText();
  const [animalId, setAnimalId] = useState(
    () =>
      (
        animals.find((animal) =>
          listings.some((item) => item.animal === animal.id),
        ) ||
        animals.find((animal) => !listingProblem(animal)) ||
        animals[0]
      )?.id ?? "",
  );
  // Deux onglets : les annonces en ligne, puis les animaux encore à proposer.
  const [mode, setMode] = useState<"mine" | "new">(
    listings.length ? "mine" : "new",
  );
  const online = (item: Animal) =>
    listings.some((profile) => profile.animal === item.id);
  const visibleAnimals = animals.filter((item) =>
    mode === "mine" ? online(item) : !online(item),
  );
  const [busy, setBusy] = useState(false);
  const animal =
    visibleAnimals.find((item) => item.id === animalId) || visibleAnimals[0];
  const listing = listings.find((item) => item.animal === animal?.id);
  const problem = animal ? listingProblem(animal) : "";
  return (
    <Modal
      onClose={onClose}
      busy={busy}
      header={false}
      className="social-modal meeting-listing-dialog"
      labelledBy="meeting-listing-title"
    >
      <div className="social-modal-heading">
        <h2 id="meeting-listing-title">{tr("Mes annonces de rencontre")}</h2>
        <button
          type="button"
          className="close"
          aria-label={tr("Fermer la fenêtre")}
          disabled={busy}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <div
        className="listing-tabs"
        role="group"
        aria-label={tr("Gestion des annonces")}
      >
        <button
          type="button"
          disabled={busy}
          aria-pressed={mode === "mine"}
          onClick={() => setMode("mine")}
        >
          {tr("Mes annonces")} <span>{listings.length}</span>
        </button>
        <button
          type="button"
          disabled={busy}
          aria-pressed={mode === "new"}
          onClick={() => setMode("new")}
        >
          <Icon name="plus" />
          {tr("Proposer un animal")}
        </button>
      </div>
      <p className="listing-step">
        {tr(
          mode === "mine"
            ? "Retrouvez vos annonces en ligne, modifiez-les ou retirez-les."
            : "Choisissez votre animal, présentez-le, puis publiez son annonce.",
        )}
      </p>
      {!animal ? (
        <>
          <p className="social-copy">
            {tr(
              mode === "mine"
                ? "Vous n’avez pas encore d’annonce en ligne."
                : animals.length
                  ? "Tous vos animaux disposent déjà d’une annonce. Retrouvez-les dans Mes annonces."
                  : "Ajoutez d’abord votre animal à votre espace : son annonce reprendra son nom, sa race, son âge et sa photo.",
            )}
          </p>
          <div className="dialog-actions">
            {mode === "mine" && (
              <button
                type="button"
                className="button"
                onClick={() => setMode("new")}
              >
                {tr("Proposer un animal")}
              </button>
            )}
            <a className="button outline" href="#animaux">
              {tr("Mes animaux")}
            </a>
          </div>
        </>
      ) : (
        <>
          <div
            className="listing-animals"
            role="group"
            aria-label={tr("Choisir un animal")}
          >
            {visibleAnimals.map((item) => (
              <button
                type="button"
                key={item.id}
                disabled={busy}
                aria-pressed={animal.id === item.id}
                onClick={() => setAnimalId(item.id)}
              >
                {item.photo ? (
                  <img src={item.photo} alt="" />
                ) : (
                  <Icon name="paw" />
                )}
                <span>
                  <strong>{item.name}</strong>
                  <small>{item.breed || tr(item.species)}</small>
                  <small>
                    {tr(
                      online(item)
                        ? "En ligne"
                        : listingProblem(item)
                          ? "Profil à compléter"
                          : "Prêt à présenter",
                    )}
                  </small>
                </span>
                <Icon name={animal.id === item.id ? "check" : "plus"} />
              </button>
            ))}
          </div>
          {problem ? (
            <>
              <p className="social-copy">{tr(problem)}</p>
              <div className="dialog-actions">
                <a className="button" href={`#animaux/${animal.id}/apercu`}>
                  {tr("Ouvrir le profil de {0}", [animal.name])}
                </a>
              </div>
            </>
          ) : (
            <ListingForm
              key={animal.id}
              animal={animal}
              listing={listing}
              busy={busy}
              setBusy={setBusy}
              onSaved={onSaved}
              onClose={onClose}
            />
          )}
        </>
      )}
    </Modal>
  );
}

const listingFields = [
  "city",
  "traits",
  "intro",
  "loves",
  "description",
  "note",
] as const;
type ListingField = (typeof listingFields)[number];

function ListingForm({
  animal,
  listing,
  busy,
  setBusy,
  onSaved,
  onClose,
}: {
  animal: Animal;
  listing?: MeetingProfile;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onSaved: (notice: string, name: string) => Promise<void>;
  onClose: () => void;
}) {
  const tr = useText();
  const [preview, setPreview] = useState(false);
  const [removeConfirm, setRemoveConfirm] = useState(false);
  const removal = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (removeConfirm)
      removal.current?.scrollIntoView({
        block: "center",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
  }, [removeConfirm]);
  const [values, setValues] = useState<Record<ListingField, string>>({
    city: listing?.city ?? "",
    traits: listing?.traits.join(", ") ?? "",
    intro: listing?.intro ?? "",
    loves: listing?.loves.join("\n") ?? "",
    description: listing?.description ?? "",
    note: listing?.note ?? "",
  });
  const [error, setError] = useState<{ field?: string; text: string } | null>(
    null,
  );
  const input = (field: ListingField) => ({
    id: "meeting-listing-" + field,
    value: values[field],
    disabled: busy,
    "aria-invalid": error?.field === field ? true : undefined,
    onChange: (event: { target: { value: string } }) => {
      setValues({ ...values, [field]: event.target.value });
      setError(null);
    },
  });
  function fail(text: string, field?: string) {
    // Le champ en erreur doit être visible pour recevoir le focus.
    setPreview(false);
    setError({ field, text });
    if (field) document.getElementById("meeting-listing-" + field)?.focus();
  }
  async function run(work: () => Promise<unknown>, notice: string) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await onSaved(notice, animal.name);
      setBusy(false);
      onClose();
    } catch (failure) {
      setBusy(false);
      fail(errorMessage(failure), errorField(failure));
    }
  }
  function save(event: FormEvent) {
    event.preventDefault();
    for (const field of ["city", "description"] as const)
      if (!values[field].trim()) return fail("Ce champ est nécessaire.", field);
    const traits = pieces(values.traits, /[,;\n]/);
    const loves = pieces(values.loves, /\n/);
    if (traits.length > meetingLimits.traits)
      return fail("Indiquez trois éléments au maximum.", "traits");
    if (loves.length > meetingLimits.loves)
      return fail("Indiquez trois éléments au maximum.", "loves");
    void run(
      () =>
        api.publishMeeting(animal.id, {
          city: values.city,
          traits,
          intro: values.intro,
          loves,
          description: values.description,
          note: values.note,
        }),
      listing
        ? "L’annonce de {0} est à jour."
        : "L’annonce de {0} est en ligne.",
    );
  }
  return (
    <form className="listing-editor" noValidate onSubmit={save}>
      <div className="listing-editor-heading">
        <div>
          <span className="listing-status">
            {tr(listing ? "Annonce en ligne" : "Nouvelle annonce")}
          </span>
          <h3>{animal.name}</h3>
          <p>
            {animal.breed} · {tr(animal.sex)}
          </p>
        </div>
        <button
          type="button"
          className="button outline"
          aria-pressed={preview}
          onClick={() => setPreview(!preview)}
        >
          <Icon name={preview ? "edit" : "eye"} />
          {tr(preview ? "Modifier" : "Aperçu")}
        </button>
      </div>
      {preview && (
        <article className="listing-preview">
          {animal.photo ? (
            <img src={animal.photo} alt={animal.name} />
          ) : (
            <div className="listing-photo-placeholder">
              <Icon name="paw" />
            </div>
          )}
          <div>
            <h3>
              {animal.name}{" "}
              <small>{values.city || tr("Ville à renseigner")}</small>
            </h3>
            <p>
              {animal.breed} · {tr(animal.sex)}
            </p>
            <p>{values.intro || tr("Une phrase pour le présenter")}</p>
            <div className="listing-preview-traits">
              {pieces(values.traits, /[,;\n]/).map((trait) => (
                <span key={trait}>{trait}</span>
              ))}
            </div>
            <h4>{tr("Notre projet de rencontre")}</h4>
            <p>
              {values.description || tr("Présentez votre projet de rencontre.")}
            </p>
            {values.loves && (
              <>
                <h4>{tr("Ses petits bonheurs")}</h4>
                <ul>
                  {pieces(values.loves, /\n/).map((love) => (
                    <li key={love}>{love}</li>
                  ))}
                </ul>
              </>
            )}
            {values.note && (
              <>
                <h4>{tr("Le mot de son propriétaire")}</h4>
                <p>{values.note}</p>
              </>
            )}
          </div>
        </article>
      )}
      <div hidden={preview} className="listing-compose">
        <aside className="listing-compose-photo">
          {animal.photo ? (
            <img src={animal.photo} alt={animal.name} />
          ) : (
            <Icon name="paw" />
          )}
          <strong>{animal.name}</strong>
          <span>
            {animal.breed} · {tr(animal.sex)}
          </span>
        </aside>
        <div className="listing-fields">
          <h3>{tr("Votre projet")}</h3>
          <p className="social-copy">
            {tr(
              "La ville et la présentation du projet sont nécessaires. Les autres informations sont facultatives.",
            )}{" "}
            {tr(
              "Le nom, la race, l’âge et la photo viennent du profil de votre animal.",
            )}
          </p>
          <div className="field">
            <label htmlFor="meeting-listing-city">{tr("Ville")}</label>
            <input
              {...input("city")}
              maxLength={meetingLimits.city}
              placeholder={tr("Ex. : Lyon")}
              autoComplete="address-level2"
            />
          </div>
          <div className="field">
            <label htmlFor="meeting-listing-description">
              {tr("Votre projet de rencontre")}
            </label>
            <textarea
              data-resize-none
              {...input("description")}
              rows={4}
              maxLength={meetingLimits.description}
              placeholder={tr(
                "Ex. : nous recherchons un mâle de la même race et souhaitons d’abord échanger entre propriétaires.",
              )}
            />
          </div>
          <h3>{tr("Ce qui le rend unique")}</h3>
          <div className="field">
            <label htmlFor="meeting-listing-traits">
              {tr("Son caractère (3 mots au plus, séparés par des virgules)")}
            </label>
            <input
              {...input("traits")}
              maxLength={90}
              placeholder={tr("Ex. : Sociable, Joueur")}
            />
          </div>
          <div className="field">
            <label htmlFor="meeting-listing-intro">
              {tr("Une phrase pour le présenter")}
            </label>
            <input {...input("intro")} maxLength={meetingLimits.intro} />
          </div>
          <div className="field">
            <label htmlFor="meeting-listing-loves">
              {tr("Ses petits bonheurs (3 au plus, un par ligne)")}
            </label>
            <textarea
              data-resize-none
              {...input("loves")}
              rows={3}
              maxLength={200}
            />
          </div>
          <div className="field">
            <label htmlFor="meeting-listing-note">
              {tr("Votre mot aux autres propriétaires")}
            </label>
            <textarea
              data-resize-none
              {...input("note")}
              rows={3}
              maxLength={meetingLimits.note}
            />
          </div>
        </div>
      </div>
      <p className="social-copy">
        {tr(
          "Votre annonce est visible par les membres disposant d’une offre payante. N’y publiez pas votre adresse personnelle.",
        )}
      </p>
      <p className="social-error" role="alert">
        {tr(error?.text)}
      </p>
      {removeConfirm && (
        <div ref={removal} className="listing-remove-confirm" role="alert">
          <p>
            {tr(
              "Retirer l’annonce de {0} ? Vous pourrez la publier à nouveau.",
              [animal.name],
            )}
          </p>
          <button
            className="button danger"
            type="button"
            disabled={busy}
            onClick={() =>
              void run(
                () => api.unpublishMeeting(animal.id),
                "L’annonce de {0} a été retirée.",
              )
            }
          >
            {tr("Retirer l’annonce")}
          </button>
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={() => setRemoveConfirm(false)}
          >
            {tr("Conserver l’annonce")}
          </button>
        </div>
      )}
      <div className="dialog-actions listing-actions">
        {listing && (
          <button
            type="button"
            className="admin-icon-button is-danger"
            aria-label={tr("Retirer l’annonce")}
            data-tooltip={tr("Retirer l’annonce")}
            disabled={busy}
            onClick={() => setRemoveConfirm(true)}
          >
            <Icon name="trash" />
          </button>
        )}
        <button className="button" type="submit" disabled={busy}>
          <Icon name={listing ? "check" : "plus"} />
          {listing ? tr("Enregistrer") : tr("Publier l’annonce")}
        </button>
        <button
          type="button"
          className="button outline cancel"
          disabled={busy}
          onClick={onClose}
        >
          {tr("Annuler")}
        </button>
      </div>
    </form>
  );
}

function CloseButton({
  label,
  onClose,
}: {
  label: string;
  onClose: () => void;
}) {
  return (
    <button
      className="close meeting-chat-close"
      type="button"
      aria-label={label}
      onClick={onClose}
    >
      <Icon name="close" />
    </button>
  );
}
