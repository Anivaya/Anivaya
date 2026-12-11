# API Anivaya

API locale : http://127.0.0.1:3001. React utilise le proxy `/api` de Vite, puis l’API lit et écrit dans SQLite ou PostgreSQL selon la configuration.

## Comptes et sessions

Les routes privées nécessitent une session. Les routes publiques (authentification, santé, paramètres et informations légales, traductions, ressources, formulaires et fiches partagées publiquement) sont déclarées dans `back/api/app.ts`. L’accès anonyme à une route privée est refusé. Les écritures utilisent JSON et vérifient l’origine du navigateur.

| Méthode     | Route                                        | Usage                                                                                                            |
| ----------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| GET         | /api/auth/session                            | Compte et profil, ou null                                                                                        |
| POST        | /api/auth/register                           | name, email, password, confirmPassword ; compte vide et session                                                  |
| POST        | /api/auth/login                              | email, password, remember facultatif ; cookie HttpOnly                                                           |
| POST        | /api/auth/logout                             | Invalide la session et expire le cookie                                                                          |
| POST        | /api/auth/password-reset                     | email ; envoie un lien valable une heure, utilisable une fois. Réponse 204 identique que l’adresse existe ou non |
| GET         | /api/auth/password-reset/:token              | `{ valid }` : le lien est-il encore utilisable                                                                   |
| POST        | /api/auth/password-reset/confirm             | token, password, confirmPassword ; change le mot de passe et ferme toutes les sessions (204)                     |
| POST        | /api/account/password-reset                  | Avec session : envoie le lien à l’adresse du compte (409 pour un compte de démonstration)                        |
| GET / PATCH | /api/profile                                 | Profil, photo et préférences                                                                                     |
| GET         | /api/profile/photo                           | Avatar privé                                                                                                     |
| GET         | /api/directory                               | Professionnels, favoris, réservations et date de Paris                                                           |
| PUT         | /api/professionals/:id/favorite              | favorite: boolean                                                                                                |
| GET         | /api/professionals/:id/slots?date=YYYY-MM-DD | Créneaux ; ignore=:bookingId pour un déplacement                                                                 |
| POST        | /api/bookings                                | professional, animal, service (index), date, time, contactName, email, note                             |
| PATCH       | /api/bookings/:id                            | date et time pour déplacer, ou status: cancelled pour annuler                                                    |
| GET         | /api/public/emergency/:token                 | Informations sélectionnées, sans session                                                                         |
| GET         | /api/public/emergency/:token/photo           | Photo si autorisée sur la fiche active                                                                           |
| DELETE      | /api/account                                 | confirmation: "SUPPRIMER" ; supprime le compte et ferme ses sessions (204)                                       |
| GET         | /api/export?categories=profile,animals       | Export JSON : profile, animals, documents, sharing, bookings                                                     |

Mot de passe : au moins 8 caractères, dont une majuscule, une minuscule et un caractère spécial (règle partagée avec React dans `shared/account.ts`), hachage scrypt avec sel aléatoire. Jeton de session aléatoire, seul son SHA-256 est stocké. Durée maximale : 24 h, ou 7 jours avec remember=true. Connexion, inscription et réinitialisation du mot de passe limitées à 30 tentatives par adresse réseau en 15 minutes. L’adresse est celle de la connexion ; derrière un proxy inverse, `TRUST_PROXY=1` fait compter la dernière adresse de `X-Forwarded-For`, celle que le proxy ajoute. Sans ce réglage l’en-tête est ignoré, car le client peut l’écrire lui-même. Les comptes de démonstration conservent leur adresse affichée ; leur suppression recrée leur espace d’exemple.

Chaque compte dispose d’un espace de données privé, sélectionné depuis la session : base SQLite en local ou schéma PostgreSQL dans le profil cloud. Les identifiants des ressources d’un autre compte ne donnent pas accès à ses données.

PATCH /api/profile attend name, email, phone, city et notifications={reminders,reservations,shares} (booléens). photo est absent pour conserver l’image, null pour la retirer, ou {type,content} pour importer du JPG/PNG/WebP en base64, 5 Mo maximum.

Le prix vient du serveur. Réservations entre demain et dans 60 jours. Conflit de créneau : 409. Aucun paiement n’est traité par cette route ; les confirmations ne constituent pas des reçus de paiement. Une réservation passée ou annulée ne peut plus être déplacée. Les disponibilités des professionnels fictifs sont calculées dans chaque espace privé.

Une fiche publique utilise un jeton imprévisible. Désactivation : 410 sans informations personnelles. Suppression : 404 et révocation du jeton ; une recréation produit un nouveau lien. Aucun identifiant d’animal complet, document privé ou adresse du foyer n’est exposé.

## Routes métier

| Méthode              | Route                         | Usage                                                                  |
| -------------------- | ----------------------------- | ---------------------------------------------------------------------- |
| GET                  | /api/health                   | État du serveur                                                        |
| GET                  | /api/dashboard                | Foyer, animaux, rappels, documents, événements, fiches d’urgence       |
| GET / POST           | /api/animals                  | Liste / création                                                       |
| GET / PATCH / DELETE | /api/animals/:id              | Carnet complet / profil / retrait                                      |
| GET                  | /api/animals/:id/photo        | Photo JPEG ou PNG                                                      |
| GET / PUT / DELETE   | /api/animals/:id/emergency    | Fiche sauvegardée / génération / retrait                               |
| POST                 | /api/events                   | Ajouter un événement                                                   |
| PATCH / DELETE       | /api/events/:id               | Modifier / retirer un événement                                        |
| POST                 | /api/reminders                | Ajouter un rappel                                                      |
| PATCH / DELETE       | /api/reminders/:id            | Modifier nom, date, fréquence ou statut / retirer                      |
| POST                 | /api/documents                | Ajouter un fichier                                                     |
| PATCH / DELETE       | /api/documents/:id            | Modifier ou remplacer / retirer                                        |
| GET                  | /api/documents/:id/file       | Télécharger le fichier                                                 |
| GET                  | /api/sharing                  | Personnes et partages avec statut calculé                              |
| POST                 | /api/people                   | Créer une personne de confiance                                        |
| PATCH / DELETE       | /api/people/:id               | Modifier / supprimer et révoquer ses partages                          |
| POST                 | /api/associations             | Associer ou retirer plusieurs personnes de plusieurs animaux           |
| POST                 | /api/shares                   | Créer des partages entre comptes                                             |
| DELETE               | /api/shares/:id               | Révoquer un partage                                             |
| PATCH                | /api/received-shares/:id      | `status` : `accepted` ou `declined`, pour une invitation en attente    |
| GET                  | /api/received-shares/:id/file | Document reçu d’un autre compte, tant que l’accès est accepté et actif |
| PATCH                | /api/notifications/:id        | `read: boolean` : marquer comme lue ou non lue                         |
| POST                 | /api/notifications/read-all   | Tout marquer comme lu ; renvoie la liste                               |

Création : 201. Lecture/modification : 200. Suppression : 204. Erreurs : `{ "error": "Message", "field": "name" }`, avec `field` facultatif.

## Administration, assistance et sécurité

Les rôles d’équipe (Administrateur, Modérateur, Support, Vétérinaire référent) sont enregistrés dans `admin_members` de la base centrale, par `npm run admin:grant -- adresse "Rôle"` ou depuis Équipe. Le rôle envoyé par le client n’est jamais pris en compte ; l’inscription l’ignore. Un compte suspendu (`account_controls`) ne peut plus se connecter (403) et ses sessions sont fermées. Un membre de l’équipe ne peut pas supprimer son propre compte (409).

| Méthode    | Route                                        | Usage                                                                                                                       |
| ---------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| GET        | /api/admin/overview                          | Rôle, compteurs, indicateurs, dossiers en attente, actions récentes et notifications non lues                               |
| GET        | /api/admin/analytics                         | Pilotage (administrateur) ; `source=maquette` pour le jeu d’exemples, `zone` et `channel` pour filtrer                      |
| GET        | /api/admin/:resource                         | Liste paginée : `q`, `status`, `scope=pending`, `category`, `sort=name\|date`, `direction`, `page`, `pageSize`              |
| POST       | /api/admin/:resource                         | Création : team (email, role), library (name, summary, body), announcements, tickets                                        |
| GET        | /api/admin/:resource/:id                     | Dossier complet avec historique                                                                                             |
| POST       | /api/admin/:resource/:id/actions             | `action`, `version` lue et `note` ; 409 si le dossier a changé ; 204 quand le dossier disparaît                             |
| GET        | /api/public/resources                        | Guides publiés après relecture et annonces diffusées (sans session)                                                         |
| POST       | /api/public/contact                          | name, email, subject, message : crée une demande d’assistance (sans session)                                                |
| POST       | /api/reports                                 | targetType: "pros", target, name, message : signalement d’une fiche de l’annuaire                                           |
| POST       | /api/appeals                                 | reference (DEC-…), message : recours sur une décision concernant le compte                                                  |
| POST       | /api/feedback                                | name, category, message : retour sur un import assisté                                                                      |
| GET        | /api/support                                 | Demandes, signalements, recours et retours du compte connecté, réponses de l’équipe incluses                                |
| GET / POST | /api/account/mfa                             | État de la double authentification / `action` setup, enable, renew ou disable avec `password` et `mfaCode`                  |
| POST       | /api/account/deletion-request                | message facultatif : demande de suppression examinée par l’équipe (409 si une demande est en cours)                         |
| POST       | /api/imports/extract                         | type, content (PDF/JPEG/PNG en base64) : lecture du document par l’IA, sans rien enregistrer ; 503 sans `OPENROUTER_API_KEY`|
| POST       | /api/imports                                 | name, kind (Fichier ou Exemple intégré) : suivi d’un import assisté validé par l’utilisateur                                |
| POST       | /api/public/emergency/:token/report          | name facultatif, message : signalement d’une fiche publique, avec ou sans session                                           |
| GET        | /api/admin/pros/:id/documents/:document/file | Pièce justificative reçue (PDF, JPEG ou PNG)                                                                                |

Ressources : `users`, `deletions`, `pros`, `reports`, `appeals`, `tickets`, `imports`, `feedback`, `announcements`, `library`, `team`, `security`, `history`, `alerts`. Chaque rôle n’accède qu’aux siennes (403 sinon). Les actions sont journalisées dans `admin_audit` avec leur auteur et leur motif.

Actions par ressource (`POST …/actions`) : `users` edit, save, reset ; `team` edit, save, et pour une invitation renew, cancel ; `deletions` delete, decline ; `pros` edit, save, proof, proof-file (`document`, `file`, `fileName`) ; `reports` decide (`status` parmi `choices`, `accountAction` Aucune sanction / Avertir le compte / Suspendre le compte), reopen, priority ; `appeals` decide ; `tickets` et `feedback` reply, feedback ticket ; `imports` retry, incident ; `announcements` save, publish, unpublish, delete ; `library` save, submit, review, publish, version, unpublish, delete ; `security` revoke (session) ou review (alerte) ; `alerts` read, unread, read-all.

Les notifications (`alerts`) gardent les dossiers réglés depuis moins de 30 jours avec l’état `Résolue` ; `Non lue` et `Lue` ne concernent que les dossiers en attente. `users` edit accepte `accountType` (Particulier ou Professionnel). `GET /api/admin/analytics` sans `source=maquette` lit les foyers réels : date d’inscription du compte, ville du profil, origine Démonstration ou Direct, et activité des carnets journalisée par la migration 010 (déclencheurs sur animaux, profils, rappels, événements et documents).

Toute attribution via `team`, y compris pour un compte existant, crée une invitation valable 14 jours. Le destinataire doit être connecté avec la bonne adresse et envoyer le jeton reçu par e-mail à `POST /api/account/invitation` (`{ token }`). Le jeton est haché en base, à usage unique ; son renouvellement invalide le lien précédent. Inscription et connexion seules ne donnent aucun rôle. Les anciennes invitations sans jeton doivent être renouvelées. Une fiche publique masquée par la modération répond 451. Les alertes de sécurité sont déposées automatiquement : cinq échecs de connexion en 15 minutes, limite de tentatives atteinte, double authentification désactivée. En développement, un jeu de dossiers fictifs permet de vérifier les parcours administratifs.

MFA : TOTP (RFC 6238, 30 s) avec secret chiffré AES-256-GCM par `MFA_ENCRYPTION_KEY` (64 caractères hexadécimaux, obligatoire en production ; une clé locale est générée sinon). Huit codes de secours à usage unique, affichés une seule fois. Quand la MFA est active, `POST /api/auth/login` exige `mfaCode` (401 avec `field: "mfaCode"` sinon). Un changement de MFA ferme les autres sessions du compte.

## Corps JSON

Animal : `{ "name": "Rio", "species": "Chien", "breed": "Labrador", "sex": "Mâle", "dob": "2024-03-12", "weight": "24" }`.
Champs complémentaires : `coat`, `identifier`, `neutered`, `food`, `routine`, `behavior`, `medical`, `contact`, `vet`. La photo utilise `photo: { "content": "BASE64", "type": "image/png" }` (JPEG/PNG, 2 Mo maximum). Un PATCH conserve les champs absents.

Événement : `{ "animal": "nala", "type": "Consultation", "date": "2026-10-21", "note": "Contrôle de démonstration" }`. Types : Consultation, Pesée, Vaccination déclarée, Autre.

Rappel : `{ "name": "Contrôle annuel", "animal": "nala", "date": "2026-12-20", "repeat": "Chaque année" }`. Répétitions : Aucune, Chaque semaine, Chaque mois, Chaque année. Statut : `{ "done": true }`. La fréquence et le délai sont enregistrés ; les notifications et e-mails sont traités par le service de rappels selon sa configuration et les préférences du compte.
Champs facultatifs : `notice` (Le jour même, 1 jour avant, 3 jours avant, 7 jours avant) et `note` (1 000 caractères). PATCH accepte aussi `animal` et conserve les champs absents.

Document : `{ "name": "Carnet", "animal": "nala", "category": "Santé", "type": "application/pdf", "content": "BASE64" }`. PDF/JPEG/PNG, 10 Mo maximum. Catégories : Santé, Identité, Assurance, Autre. PATCH accepte nom, animal, catégorie et éventuellement un nouveau fichier. Le BLOB est exclu des listes ; `url` et `hasFile` indiquent sa disponibilité.
Ajouter `?preview=1` à la route du fichier permet son affichage intégré (PDF/image). Supprimer un document révoque ses partages.

Personne : `{ "name": "Alex", "role": "Proche", "email": "alex@example.test", "phone": "", "note": "", "animals": ["nala"] }`. Nom obligatoire ; e-mail ou téléphone requis. Rôles : Proche, Famille, Garde, Professionnel, Autre. `animals` est facultatif ; un tableau vide retire toutes les associations. Les doublons de coordonnées sont refusés. Les personnes sont communes à la page Partage et aux carnets.

Associations : `{ "people": ["ID_PERSONNE"], "animals": ["nala", "milo"], "mode": "add" }`. `mode` accepte `add` et `remove`. L’opération est atomique ; retirer une association ne révoque aucun partage.

Partage multiple : `{ "documents": ["ID_DOCUMENT"], "people": ["ID_PERSONNE"], "until": "2099-01-01" }`. Chaque destinataire doit avoir un e-mail. Variante ponctuelle : remplacer `people` par `recipient` et `email`. La date de fin est inclusive, comparée au jour courant en Europe/Paris, et ne peut pas être passée. Le serveur crée chaque paire document/destinataire et renvoie `{ "created": 2, "skipped": 1 }` ; les accès actifs déjà existants sont conservés. Si aucun accès n’est créé, réponse 400. Maximum 500 accès par opération.

Les listes renvoient `status` : `active`, `expired` ou `revoked`. `GET /api/dashboard` inclut également `today`, `people` et `shares`. Le carnet individuel renvoie les contacts associés et les partages de ses documents. Les coordonnées d’un partage sont une copie au moment de sa création ; la modification d’un contact ne les change pas rétroactivement. Supprimer une personne révoque ses accès, même après modification de son e-mail.

Les partages créent des invitations pour le compte destinataire, accessibles dans « Partage avec moi ». Le téléchargement exige un accès accepté, actif et non révoqué. L’envoi d’un e-mail dépend du fournisseur configuré et des préférences applicables.

Fiche d’urgence (PUT) : `{ "active": true, "photo": true, "details": true, "notes": false, "contact": true, "vet": false }`. Tous les choix sont booléens. Le serveur sauvegarde les choix, une copie des informations sélectionnées et un QR SVG. Identifiant complet et documents restent exclus. Le QR contient le lien vers la fiche publique. Les informations affichées suivent la dernière configuration sauvegardée et active. Les changements du profil sont repris lors du prochain enregistrement de la fiche.

La route `POST /api/animals/:id/emergency/preview` accepte les mêmes options que PUT et renvoie le QR recalculé sans publier ni sauvegarder les choix (le jeton public peut être réservé en base). React annule les requêtes précédentes quand les options changent ; seule la configuration sauvegardée est affichée dans le dashboard.

Partages reçus : `GET /api/dashboard` inclut `receivedShares` avec `state` (`pending`, `accepted`, `expired`, `revoked`, `declined`). `content` n’est renvoyé que pour un accès actif. Répondre à une invitation qui n’est plus en attente renvoie 409.

Notifications : `GET /api/dashboard` inclut `notifications`, de la plus récente à la plus ancienne : `{ "id", "category", "title", "text", "href", "action", "date", "read" }`. Catégories : `reminders`, `reservations`, `shares`, `documents`, `account`. `href` est un lien interne de l’application (par exemple `#rappels`). Chaque compte reçoit une notification de bienvenue ; le compte de démonstration a aussi des exemples. Des e-mails peuvent accompagner les rappels, réservations et partages selon la configuration et les préférences.

## Communautés

Données partagées entre tous les comptes, dans la base centrale (tables `social_*`). Les personnes sont identifiées par l’identifiant de leur compte. Sans authentification, ces routes répondent 404.

| Méthode       | Route                                       | Usage                                                                                               |
| ------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| GET           | /api/social                                 | Vue du compte : personnes, communautés, événements, discussions lisibles, amis, blocages            |
| POST / PATCH  | /api/social/communities[/:id]               | name, city, topic, description ; modification réservée au créateur                                  |
| DELETE        | /api/social/communities/:id                 | Supprime la discussion et annule les événements à venir                                             |
| POST          | /api/social/communities/:id/join, /leave    | Rejoindre ou quitter ; la gestion passe au membre suivant                                           |
| POST / PATCH  | /api/social/events[/:id]                    | name, city, place, date (à venir), capacity (1 à 200), community, description                       |
| POST          | /api/social/events/:id/cancel               | Annulation par l’organisateur                                                                       |
| POST          | /api/social/events/:id/participation        | join: boolean ; 409 si complet, fermé ou communauté non rejointe                                    |
| POST          | /api/social/threads                         | people, name facultatif (groupe privé) ; renvoie l’id, réutilise un message privé existant          |
| POST          | /api/social/threads/:id/members, /leave     | Inviter (créateur d’un groupe privé) ou quitter                                                     |
| PATCH         | /api/social/threads/:id                     | name (2 à 90 caractères), photo {type, content} ou null ; membres d’un groupe privé ou organisateur |
| GET           | /api/social/threads/:id/photo               | Photo de la discussion, réservée à ses membres                                                      |
| POST / DELETE | /api/social/threads/:id/messages[/:message] | text (3 000 caractères), photo {type, content} JPG/PNG/WebP 1 Mo ; supprimer ses messages           |
| POST          | /api/social/threads/:id/read                | Marque lu ; alimente « Lu » chez les autres membres                                                 |
| GET           | /api/social/photos/:message                 | Photo jointe, réservée aux membres de la discussion                                                 |
| PUT           | /api/social/friends/:person                 | action : request, accept ou remove                                                                  |
| PUT           | /api/social/blocks/:person                  | blocked: boolean ; bloquer masque les messages et retire l’amitié                                   |
| POST          | /api/social/reports                         | type (person ou message), target, reason                                                            |

Un nouveau message crée ou met à jour une notification par discussion chez les autres membres (`social-thread-<id>`) ; une demande d’ami crée `social-friend-<id>`. Lire la discussion marque sa notification comme lue. La suppression d’un compte le retire des communautés, des événements, des discussions et des relations.

## Persistance

SQLite : `back/database/data/anivaya.sqlite`, exclue de Git. Les migrations sont appliquées automatiquement une seule fois via `schema_migrations` ; les données existantes sont conservées. Les données fictives sont réservées au développement et aux modes de démonstration explicites. Animaux, événements, rappels et documents utilisent une suppression logique ; retirer un animal masque aussi son carnet et ses fichiers.

`DATABASE_PATH` choisit une autre base ; `PORT` change le port API (adapter également le proxy Vite). Node >= 22.18 est requis. Installer les dépendances avec `npm --prefix back install`.

Les comptes sont isolés ; notifications et partages utilisent l’API persistante. Les réservations sont sans paiement en ligne. Les documents initiaux sont des exemples de développement sans fichier. En production standard, aucun compte ni contenu de démonstration n’est créé. Les modes de recette et de démonstration isolée sont décrits dans [le guide cloud](../../CLOUD-SETUP.md).

## Formulaires publics et désinscription

- `POST /api/public/leads` (sans session, 201) : `kind` (`liste-attente`, `pro`, `clinique`, `entreprise`), `name`, `email`, `consent: true`, `requestId` UUID. Champs conditionnels : `profile`, `animals` (`chien`, `chat`), `plan` (`gratuit`, `plus`, `famille`), `activity`, `organization`, `organizationType`, `phone`, `message`. `postalCode` facultatif : cinq chiffres, avec conservation du zéro initial. Réponse `{ "accepted": true }`, y compris après répétition identique. La réponse reste uniforme pour ne pas révéler une inscription antérieure ; aucun jeton ni résultat d’envoi d’e-mail n’est exposé. Erreur 400 avec `field` et `fields` (messages par champ) ; 429 après 20 tentatives en 15 minutes par adresse réseau. Aucune lecture publique des demandes. Une demande et son ticket administratif sont enregistrés dans une transaction.
- `POST /api/auth/register` accepte `postalCode` facultatif.
- `GET /api/profile`, `GET /api/auth/session`, `PATCH /api/profile` et l’export du profil incluent `postalCode`. Une modification sans ce champ conserve sa valeur ; une chaîne vide l’efface.

Les demandes publiques alimentent `/api/admin/tickets` et utilisent les droits de cette ressource. Les formulaires ne créent ni session, ni rôle professionnel, ni abonnement payant. La liste d’attente envoie un e-mail transactionnel avec son lien de désinscription. Les autres formulaires ne déclenchent pas d’e-mail automatique.

- `POST /api/public/unsubscribe-link` : `email`, réponse générique `{ accepted: true }` que l’adresse soit inscrite ou non. Envoie un lien personnel aux adresses inscrites, y compris les anciennes demandes.
- `POST /api/public/unsubscribe` : `token` aléatoire de 64 caractères hexadécimaux, transmis depuis `#desinscription/<token>`. Un GET ne retire jamais le consentement. Le POST est idempotent, met à jour `public_waitlist_subscriptions.withdrawn_at` et indique le retrait dans les tickets associés. Le jeton est stocké uniquement sous forme de SHA-256 ; les liens personnels ne sont jamais renvoyés par l’API publique.
- Une nouvelle inscription explicite peut réactiver le consentement ; rejouer une ancienne requête ne le réactive pas. Toute future campagne doit sélectionner uniquement les souscriptions dont `withdrawn_at IS NULL`. Les demandes historiques restent distinctes de ce consentement courant.
- Ces routes partagent la limite de 20 tentatives / 15 minutes / adresse réseau. La migration centrale `016_public_unsubscribe.sql` conserve les demandes existantes.

## Traductions de l’interface

`GET /api/translations?scope=admin&lang=en` est public et renvoie `{ language, scope, version, messages }`. `scope` accepte `home`, `particular` ou `admin` (défaut `home`) ; `lang` accepte `fr` ou `en` (défaut `fr`). Une valeur non reconnue renvoie 400. La réponse porte un `ETag` et `Cache-Control: no-cache` : le navigateur conserve le catalogue et le revalide (304 sans contenu tant qu’il n’a pas changé) ; elle est compressée en gzip quand le client l’accepte. Les autres réponses de l’API restent en `no-store`. `messages` associe chaque texte source français à sa traduction ; les catalogues particulier et admin incluent les menus, formulaires du profil et pied de page communs. Le catalogue particulier sert aussi aux pages ouvertes sans session (connexion, inscription, mot de passe oublié, désinscription, Contact et Informations publics). Le catalogue admin ajoute les tableaux, filtres, actions, erreurs et indicateurs de l’administration. Les paramètres `{0}`, `{1}`, etc. sont remplacés côté React après traduction, sans traduire leurs valeurs. Les statuts, rôles et choix envoyés aux routes métier restent en français ; seules leurs étiquettes affichées changent.

Les catalogues statiques versionnés de `shared/translations/` sont la source commune de l’API et du secours local chargé à la demande. La route ne nécessite ni clé de fournisseur externe, ni migration SQLite, ni contenu personnel. La préférence FR/EN reste mémorisée dans le navigateur. En français, langue source, React n’appelle pas la route : chaque texte s’affiche tel quel. Les enregistrements métier, noms et fichiers en base ne sont pas modifiés. Les tests `translations.test.ts` couvrent la route, les paramètres, le cache, les clés de l’interface et la conservation des noms ; `translation-coverage.test.ts` vérifie que chaque texte passé à `tr(...)` dans React a son entrée anglaise.

## Production

`GET /api/public/legal` renvoie les sections légales relues (ou `null` en développement sans fichier). `GET /api/health` ne répond OK qu’après l’initialisation des services et la migration des réservations.

Les réservations des comptes connectés sont dans `shared_bookings` (base centrale), avec filtrage propriétaire pour lecture/modification/export et unicité du créneau entre propriétaires. Les anciennes réservations sont importées avant de servir les requêtes ; un conflit réel bloque le démarrage sans supprimer de données. Les réservations fictives `demo-*` restent hors du calendrier réel.

Limites persistantes : Contact 5 requêtes/15 min/IP et 5/h/adresse destinataire ; signalement public 10/15 min/IP ; validation d’invitation 10/15 min/compte ; écritures connectées 120/min/compte ; IA 10/jour/compte, 100/jour/installation, 2 requêtes simultanées. Les fenêtres commencent à la première demande et expirent après leur durée. Un dépassement répond 429. Une seule instance API est prise en charge.
