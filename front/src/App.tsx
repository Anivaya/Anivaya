import {
  PublicAvailability,
  useLoadPublicSettings,
  usePublicAvailability,
} from "./shared/publicAvailability.ts";
import Offers from "./pages/offers/Offers.tsx";
import {
  AccountFeatures,
  FreeOnlyToggle,
} from "./pages/offers/FeatureVisibility.tsx";
import { PaidMeetings } from "./pages/offers/OfferFields.tsx";
import { useSubscription } from "./pages/offers/useOffers.ts";
import TestingNotice from "./shared/layout/TestingNotice.tsx";
import { useText } from "./shared/i18n/HomeLocale.tsx";
import type { ComponentType, Dispatch, SetStateAction } from "react";
import { HomeLocale } from "./shared/i18n/HomeLocale.tsx";
import { useTranslations } from "./shared/i18n/useTranslations.ts";
import { translationScope } from "../../shared/translations.ts";
import {
  legalPage,
  publicSection,
  publicView,
} from "../../shared/public-routes.ts";
import { AdminViewContext } from "./shared/layout/AdminViewContext.ts";
import PublicFooter from "./shared/layout/PublicFooter.tsx";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { AuthUser, Profile } from "../../shared/account.ts";
import type {
  Actions,
  Animal,
  Dashboard,
  DialogControls,
  DialogKind,
  DialogState,
  Document,
  OpenDialog,
  PageProps,
  Reminder,
} from "./shared/types.ts";
import { errorMessage } from "./shared/types.ts";
import { api } from "./shared/services/api.ts";
import { applyAccountPreferences } from "./shared/accountPreferences.ts";
import { useDashboard } from "./shared/hooks.ts";
import Sidebar, { AccountMenu, SIDEBAR_ID } from "./shared/layout/Sidebar.tsx";
import { isTabNavigation } from "./shared/layout/tabNavigation.ts";
import Modal from "./shared/ui/Modal.tsx";
import AuthPage from "./pages/auth/AuthPage.tsx";
import PublicEmergencyPage from "./pages/animals/PublicEmergencyPage.tsx";
import DashboardPage from "./pages/dashboard/DashboardPage.tsx";
import AnimalsPage from "./pages/animals/AnimalsPage.tsx";
import RemindersPage from "./pages/reminders/RemindersPage.tsx";
import DocumentsPage from "./pages/documents/DocumentsPage.tsx";
import SharingPage from "./pages/sharing/SharingPage.tsx";
import ProfilePage from "./pages/profile/ProfilePage.tsx";
import DirectoryPage from "./pages/directory/DirectoryPage.tsx";
import NotificationsPage from "./pages/notifications/NotificationsPage.tsx";
import CommunitiesPage from "./pages/communities/CommunitiesPage.tsx";
import MeetingsPage from "./pages/meetings/MeetingsPage.tsx";
import {
  meetingRoute,
  parseMeetingFilters,
} from "./pages/meetings/profiles.ts";
import ContactPage, {
  PublicContactPage,
} from "./pages/contact/ContactPage.tsx";
import ResetPasswordPage from "./pages/auth/ResetPasswordPage.tsx";
import UnsubscribePage from "./pages/auth/UnsubscribePage.tsx";
import InvitationPage from "./pages/auth/InvitationPage.tsx";
import Icon from "./shared/ui/Icon.tsx";
import {
  AnimalDetails,
  AnimalForm,
  RecordAction,
} from "./pages/animals/AnimalDialogs.tsx";
import {
  ReminderDetails,
  ReminderForm,
} from "./pages/reminders/ReminderDialogs.tsx";
import {
  DocumentDetails,
  DocumentForm,
  DeleteDocument,
  DownloadDocuments,
  DeleteDocuments,
} from "./pages/documents/DocumentDialogs.tsx";
import SharingDialog from "./pages/sharing/SharingDialogs.tsx";
import AiImport from "./pages/documents/AiImport.tsx";
const HomePage = lazy(() => import("./pages/home/HomePage.tsx"));
const AdminWorkspace = lazy(() => import("./pages/admin/AdminWorkspace.tsx"));

/** Pages de l’espace connecté : titre du fil d’Ariane et contenu tiré du dashboard. */
const workspacePages: Record<
  string,
  { title: string; Page?: ComponentType<PageProps> }
> = {
  espace: { title: "Vue d’ensemble", Page: DashboardPage },
  animaux: { title: "Mes animaux", Page: AnimalsPage },
  rencontres: { title: "Rencontres" },
  abonnement: { title: "Mon abonnement" },
  rappels: { title: "Mes rappels", Page: RemindersPage },
  documents: { title: "Mes documents", Page: DocumentsPage },
  partage: { title: "Partage", Page: SharingPage },
  annuaire: { title: "Professionnels" },
  reservations: { title: "Professionnels" },
  profil: { title: "Gestion de profil" },
  notifications: { title: "Notifications", Page: NotificationsPage },
  contact: { title: "Contact" },
  informations: { title: "Informations du service" },
  communautes: { title: "Communautés" },
};
/** Pages secondaires, plus étroites que le tableau de bord. */
const secondaryPages = new Set(["notifications", "contact", "informations"]);
/** Anciens onglets de « Contact et informations », devenus la page Informations du service. */
const informationTabs = new Set(["ressources", "service", "donnees"]);

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const settings = useLoadPublicSettings();
  const [hash, setHash] = useState(location.hash);
  const translate = useTranslations(
    translationScope(
      hash,
      (!!user && !user.adminRole) || hash.startsWith("#urgence/"),
    ),
  );
  const tr = translate;
  useEffect(() => {
    const update = () => setHash(location.hash);
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return (
    <HomeLocale.Provider value={translate}>
      <PublicAvailability.Provider value={settings}>
        <TestingNotice />
        <AdminViewContext.Provider value={!!user?.adminRole}>
          <Suspense
            fallback={
              <div className="session-screen" role="status">
                {tr("Chargement de la page…")}
              </div>
            }
          >
            <AppContent user={user} setUser={setUser} />
          </Suspense>
          {publicSection(hash) === null && <PublicFooter />}
        </AdminViewContext.Provider>
      </PublicAvailability.Provider>
    </HomeLocale.Provider>
  );
}
function Redirect({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return null;
}

function AppContent({
  user,
  setUser,
}: {
  user: AuthUser | null;
  setUser: Dispatch<SetStateAction<AuthUser | null>>;
}) {
  const tr = useText();
  const {
    legal,
    emailFormsAvailable,
    loading: settingsLoading,
  } = usePublicAvailability();
  const sessionVersion = useRef(0);
  // Langue et « Gratuit uniquement » : repris du profil à chaque changement de compte.
  const accountId = user?.id;
  useEffect(() => {
    applyAccountPreferences(user);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- relu au changement de compte seulement
  }, [accountId]);
  const [route, setRoute] = useState(
    () => window.location.hash.slice(1) || "accueil",
  );
  const [loading, setLoading] = useState(true),
    [deletedNotice, setDeletedNotice] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const navigate = () => {
      const nextRoute = window.location.hash.slice(1) || "accueil";
      setRoute(nextRoute);
      if (nextRoute.split("/")[0] !== "accueil" && !isTabNavigation())
        window.scrollTo(0, 0);
    };
    const expired = () => {
      sessionVersion.current++;
      setUser(null);
      window.location.hash = "connexion";
    };
    window.addEventListener("hashchange", navigate);
    window.addEventListener("anivaya-session-expired", expired);
    return () => {
      window.removeEventListener("hashchange", navigate);
      window.removeEventListener("anivaya-session-expired", expired);
    };
  }, [setUser]);
  useEffect(() => {
    // Une connexion ou une déconnexion survenue entre-temps rend cette réponse obsolète.
    const controller = new AbortController();
    const version = sessionVersion.current;
    api
      .session(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted && version === sessionVersion.current)
          setUser(value);
      })
      .catch((e) => {
        if (!controller.signal.aborted && version === sessionVersion.current)
          setError(errorMessage(e));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [setUser]);
  const [requestedPage, ...params] = route.split("/");
  const page =
    requestedPage === "contact" && informationTabs.has(params[0])
      ? "informations"
      : requestedPage;
  const homeSection = publicSection(`#${route}`);
  // Critères d’une recherche de rencontre, conservés pendant la connexion :
  // #connexion/rencontres/?… depuis l’accueil, ou #rencontres/?… ouvert sans session.
  const meetingSearch =
    page === "rencontres"
      ? params.join("/").replace(/^\?/, "")
      : (page === "connexion" || page === "inscription") &&
          params[0] === "rencontres"
        ? params.slice(1).join("/").replace(/^\?/, "")
        : undefined;
  const authenticated = (value: AuthUser) => {
    sessionVersion.current++;
    setLoading(false);
    setUser(value);
    setError("");
    // Un membre de l’équipe arrive sur son tableau de bord d’administration.
    const destination =
      params[0] === "invitation" && /^[a-f0-9]{64}$/.test(params[1] || "")
        ? `invitation/${params[1]}`
        : value.adminRole
          ? "admin/dashboard"
          : meetingSearch !== undefined
            ? meetingRoute(parseMeetingFilters(meetingSearch))
            : "espace";
    window.location.assign(`#${destination}`);
  };
  const logout = async () => {
    await api.logout();
    sessionVersion.current++;
    setUser(null);
    window.location.hash = "connexion";
  };
  /** Le serveur a déjà fermé la session : retour à l’accueil avec une confirmation. */
  const accountDeleted = () => {
    sessionVersion.current++;
    setUser(null);
    setDeletedNotice(true);
    window.location.hash = "accueil";
  };
  if (homeSection && legalPage(homeSection) && !legal) {
    return settingsLoading ? (
      <div className="session-screen" role="status">
        {tr("Chargement…")}
      </div>
    ) : (
      <Redirect key={route} to="#accueil" />
    );
  }
  const needsEmail =
    page === "mot-de-passe" ||
    page === "reinitialisation" ||
    (page === "desinscription" && !params[0]) ||
    (page === "contact" && params[0] !== "recours");
  if (settingsLoading && needsEmail)
    return (
      <div className="session-screen" role="status">
        {tr("Chargement…")}
      </div>
    );
  if (!settingsLoading && !emailFormsAvailable) {
    if (
      homeSection &&
      [
        "inscription",
        "pro-inscription",
        "clinique-inscription",
        "entreprise-contact",
      ].includes(homeSection)
    )
      return <Redirect key={route} to={"#" + publicView(homeSection)} />;
    if (page === "contact" && params[0] !== "recours")
      return <Redirect key={route} to="#informations" />;
    if (page === "mot-de-passe" || page === "reinitialisation")
      return <Redirect key={route} to="#connexion" />;
    if (page === "desinscription" && !params[0])
      return <Redirect key={route} to="#accueil" />;
  }
  if (homeSection === "bientot") return <Redirect key={route} to="#accueil" />;
  if (page === "urgence")
    return (
      <PublicEmergencyPage key={route} token={params[0]?.split("?")[0] || ""} />
    );
  if (page === "desinscription")
    return <UnsubscribePage key={route} token={params[0]?.split("?")[0]} />;
  if (homeSection !== null)
    return (
      <HomePage
        user={user}
        onLogout={logout}
        section={homeSection}
        accountDeleted={deletedNotice}
        onDismiss={() => setDeletedNotice(false)}
      />
    );
  // « Mot de passe oublié », puis le lien reçu par e-mail (#mot-de-passe/<jeton>).
  if (page === "reinitialisation" || page === "mot-de-passe")
    return (
      <ResetPasswordPage
        // Recréée quand la session arrive, pour proposer l’e-mail du compte.
        key={`${route}-${user?.id ?? ""}`}
        token={page === "mot-de-passe" ? (params[0] ?? "") : undefined}
        email={user?.profile.email}
        invitationToken={
          page === "reinitialisation"
            ? params[0] === "invitation"
              ? params[1]
              : undefined
            : params[1] === "invitation"
              ? params[2]
              : undefined
        }
      />
    );
  if (page === "connexion" || page === "inscription")
    return (
      <AuthPage
        register={page === "inscription"}
        invitationToken={
          params[0] === "invitation" && /^[a-f0-9]{64}$/.test(params[1] || "")
            ? params[1]
            : undefined
        }
        meetingSearch={meetingSearch}
        onAuthenticated={authenticated}
      />
    );
  if (loading)
    return (
      <div className="session-screen" role="status">
        {tr("Chargement de votre espace…")}
      </div>
    );
  if (error)
    return (
      <div className="session-screen" role="alert">
        <p>{tr(error)}</p>
        <button className="button" onClick={() => window.location.reload()}>
          {tr("Réessayer")}
        </button>
      </div>
    );
  if (page === "invitation")
    return (
      <InvitationPage
        key={route}
        token={params[0] || ""}
        user={user}
        onAccepted={authenticated}
        onLogout={logout}
      />
    );
  if (!user)
    return page === "contact" || page === "informations" ? (
      <PublicContactPage section={page} tab={params[0]} />
    ) : (
      <AuthPage
        register={false}
        meetingSearch={meetingSearch}
        onAuthenticated={authenticated}
      />
    );
  if (page === "admin")
    return (
      <AdminWorkspace
        key={user.id}
        user={user}
        route={route}
        onLogout={logout}
        onProfileChanged={async (profile) => setUser({ ...user, profile })}
        onAccountDeleted={accountDeleted}
      />
    );
  return (
    <Workspace
      key={user.id}
      user={user}
      page={Object.hasOwn(workspacePages, page) ? page : "espace"}
      params={params}
      onLogout={logout}
      onProfileChanged={async (profile) => setUser({ ...user, profile })}
      onUserChanged={setUser}
      onAccountDeleted={accountDeleted}
    />
  );
}

function Workspace({
  user,
  page,
  params,
  onLogout,
  onProfileChanged,
  onUserChanged,
  onAccountDeleted,
}: {
  user: AuthUser;
  page: string;
  params: string[];
  onLogout: () => Promise<void>;
  onProfileChanged: (profile: Profile) => Promise<void>;
  /** Après un changement d’offre : la session relue remplace le compte affiché. */
  onUserChanged: (user: AuthUser) => void;
  onAccountDeleted: () => void;
}) {
  const tr = useText();
  const [modal, setModal] = useState<DialogState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const { data, loading, error, reload } = useDashboard();
  const { subscription, refresh: refreshSubscription } =
    useSubscription(reload);
  const planChanged = useCallback(async () => {
    const value = await api.session();
    if (value) onUserChanged(value);
    await Promise.all([refreshSubscription(), reload().catch(() => {})]);
  }, [onUserChanged, refreshSubscription, reload]);
  useEffect(() => {
    const focusContent = () => {
      if (!isTabNavigation())
        document
          .getElementById("dashboard-content")
          ?.focus({ preventScroll: true });
    };
    window.addEventListener("hashchange", focusContent);
    return () => window.removeEventListener("hashchange", focusContent);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  /** Recharge l’espace après une modification, ferme la fenêtre et confirme. */
  async function refresh(message = "") {
    await reload().catch(() => {});
    setModal(null);
    setNotice(message);
  }
  async function toggleReminder(reminder: Reminder) {
    setPending(reminder.id);
    try {
      await api.setReminder(reminder.id, !reminder.done);
      await reload();
      setNotice(
        reminder.done ? "Rappel remis à faire." : "Rappel marqué comme fait.",
      );
    } catch (failure) {
      setNotice(errorMessage(failure));
    } finally {
      setPending(null);
    }
  }
  const openDialog: OpenDialog = (kind, item) => setModal({ kind, item });
  const actions: Actions = {
    add: (kind, animal) =>
      openDialog(`add-${kind}`, animal ? { animal } : undefined),
    openAnimal: (item) =>
      page === "animaux"
        ? (window.location.hash = `animaux/${item.id}/apercu`)
        : openDialog("animal", item),
    openRecord: (item) => {
      window.location.hash = `animaux/${item.id}/apercu`;
      setModal(null);
    },
    openDialog,
    saved: refresh,
    toggleReminder,
  };
  const { title, Page } = workspacePages[page];
  const unread = data?.notifications.filter((n) => !n.read).length ?? 0;
  return (
    <>
      <a
        className="skip"
        href="#dashboard-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("dashboard-content")?.focus();
        }}
      >
        {tr("Aller au contenu")}
      </a>
      <div
        className={`workspace ${page !== "espace" ? "section-mode" : ""} ${page === "documents" ? "documents-mode" : ""}`}
      >
        <Sidebar
          user={user}
          page={page}
          profile={user.profile}
          onLogout={onLogout}
          open={menuOpen}
          onClose={closeMenu}
        />
        <div className="app-main">
          <header className="app-top">
            {/* Sur tablette et mobile : bouton menu à gauche, à la place du logo. */}
            <button
              type="button"
              className="menu-toggle"
              aria-label={tr("Ouvrir le menu de navigation")}
              aria-expanded={menuOpen}
              aria-controls={SIDEBAR_ID}
              onClick={() => setMenuOpen(true)}
            >
              <Icon name="menu" />
            </button>
            <strong className="top-title">{tr("Mon espace")}</strong>
            <small>/ {tr(title)}</small>
            <FreeOnlyToggle user={user} />
            <a
              href="#notifications"
              className="notification-bell"
              title={tr("Centre de notifications")}
              aria-label={
                unread
                  ? tr("Notifications, {0} non lues", [unread])
                  : tr("Notifications")
              }
              aria-current={page === "notifications" ? "page" : undefined}
            >
              <Icon name="bell" />
              {unread > 0 && (
                <span className="notification-count" aria-hidden="true">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </a>
            <AccountMenu profile={user.profile} onLogout={onLogout} mobile />
          </header>
          <main
            className={
              "app-content" +
              (secondaryPages.has(page) ? " secondary-page" : "")
            }
            id="dashboard-content"
            tabIndex={-1}
            aria-busy={loading}
          >
            {loading && !data && (
              <p className="empty" role="status">
                {tr("Chargement de votre espace…")}
              </p>
            )}
            {error && (
              <div className="empty error-panel" role="alert">
                <p>{tr(error)}</p>
                <button
                  className="button outline"
                  onClick={() => reload().catch(() => {})}
                >
                  {tr("Réessayer")}
                </button>
              </div>
            )}
            {data && Page && (
              <Page
                data={data}
                actions={actions}
                pending={pending}
                params={params}
              />
            )}
            {page === "profil" && (
              <ProfilePage
                profile={user.profile}
                demo={user.demo}
                initialTab={params[0]}
                subscription={subscription}
                onSubscriptionChanged={planChanged}
                onDeleted={onAccountDeleted}
                onSaved={async (profile) => {
                  await onProfileChanged(profile);
                  await reload();
                }}
              />
            )}
            {page === "espace" && data && (
              <AccountFeatures
                user={user}
                subscription={subscription}
                onChanged={planChanged}
              />
            )}
            {page === "abonnement" && (
              <div className="subscription-page">
                <div className="welcome">
                  <div>
                    <h1>{tr("Mon abonnement")}</h1>
                    <p>
                      {tr(
                        "Votre offre actuelle et les niveaux supérieurs, sans perdre vos services.",
                      )}
                    </p>
                  </div>
                </div>
                <Offers
                  user={user}
                  subscription={subscription}
                  onChanged={planChanged}
                />
              </div>
            )}
            {page === "communautes" && <CommunitiesPage params={params} />}
            {page === "rencontres" && (
              <PaidMeetings
                user={user}
                subscription={subscription}
                onChanged={planChanged}
              >
                <MeetingsPage
                  search={params.join("/").replace(/^\?/, "")}
                  animals={data?.animals ?? []}
                />
              </PaidMeetings>
            )}
            {(page === "contact" || page === "informations") && (
              <ContactPage
                key={page + (params[0] ?? "")}
                section={page}
                profile={user.profile}
                initialTab={params[0]}
              />
            )}
            {data && (page === "annuaire" || page === "reservations") && (
              <DirectoryPage
                animals={data.animals}
                profile={user.profile}
                reservations={page === "reservations"}
              />
            )}
          </main>
        </div>
      </div>
      {modal && data && (
        <ActionDialog
          key={`${modal.kind}-${modal.item?.id || "new"}`}
          modal={modal}
          data={data}
          onClose={() => setModal(null)}
          onOpenRecord={actions.openRecord}
          onOpenDialog={openDialog}
          onSaved={refresh}
        />
      )}
      <div className="toast" role="status" hidden={!notice}>
        {tr(notice)}
      </div>
    </>
  );
}

const sharingDialogs = new Set<DialogKind>([
  "add-person",
  "edit-person",
  "delete-person",
  "remove-person",
  "associate-people",
  "share-document",
  "share-documents",
  "share-details",
  "revoke-share",
]);

/** Ouvre la fenêtre métier correspondant au type demandé. */
function ActionDialog({
  modal,
  data,
  onClose,
  onSaved,
  onOpenRecord,
  onOpenDialog,
}: {
  modal: DialogState;
  data: Dashboard;
  onClose: () => void;
  onSaved: DialogControls["onSaved"];
  onOpenRecord: Actions["openRecord"];
  onOpenDialog: OpenDialog;
}) {
  const [busy, setBusy] = useState(false);
  const { kind } = modal;
  if (kind === "ai-import")
    return (
      <AiImport
        data={data}
        animal={modal.item?.animal}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
  const props = {
    kind,
    onOpenRecord,
    onOpenDialog,
    data,
    onClose,
    onSaved,
    busy,
    setBusy,
  };
  const item = modal.item || {};
  let content;
  switch (kind) {
    case "animal":
      content = <AnimalDetails {...props} item={item as Animal} />;
      break;
    case "add-animal":
    case "edit-animal":
      content = <AnimalForm {...props} item={item as Partial<Animal>} />;
      break;
    case "reminder":
      content = <ReminderDetails {...props} item={item as Reminder} />;
      break;
    case "record-reminder":
    case "add-reminder":
    case "edit-reminder":
      content = <ReminderForm {...props} item={item as Partial<Reminder>} />;
      break;
    case "document":
      content = <DocumentDetails {...props} item={item as Document} />;
      break;
    case "delete-document":
      content = <DeleteDocument {...props} item={item as Document} />;
      break;
    case "download-documents":
      content = <DownloadDocuments {...props} item={item} />;
      break;
    case "delete-documents":
      content = <DeleteDocuments {...props} item={item} />;
      break;
    case "add-document":
    case "edit-document":
      content = <DocumentForm {...props} item={item as Partial<Document>} />;
      break;
    case "record-event":
    case "edit-event":
    case "view-event":
    case "habits":
    case "delete-record-item":
      content = <RecordAction {...props} item={item} />;
      break;
    default:
      content = <SharingDialog {...props} item={item} />;
  }
  return (
    <Modal
      onClose={onClose}
      busy={busy}
      header={kind !== "animal"}
      className={
        kind === "animal"
          ? "animal-modal"
          : sharingDialogs.has(kind)
            ? "sharing-modal"
            : ""
      }
    >
      {content}
    </Modal>
  );
}
