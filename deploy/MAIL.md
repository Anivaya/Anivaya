# Envoi réel des e-mails Anivaya

Le service commun couvre les mots de passe oubliés, invitations de l’équipe, partages,
réservations, support, décisions de modération, formulaires publics et rappels.
Resend utilise HTTPS ; SMTP reste disponible pour un hébergement compatible.
Cette préparation locale ne publie rien et ne change aucun réglage en ligne.

## Préparer Resend

1. Créer le compte dans [Resend](https://resend.com).
2. Ajouter un domaine que vous contrôlez dans **Domains**. Un sous-domaine dédié
   tel que `notifications.votre-domaine.fr` permet de séparer les envois applicatifs.
3. Chez le gestionnaire DNS du domaine, ajouter exactement les enregistrements
   indiqués par Resend, puis attendre le statut **Verified**. Ne pas remplacer les
   enregistrements de la messagerie existante. Les valeurs sont propres au compte.
4. Créer une clé API limitée à l’envoi et au domaine choisi. La conserver seulement
   dans `.env` local puis, lors du déploiement autorisé, dans les secrets du backend.
   Ne jamais la mettre dans Git, le chat, le frontend ou une variable `VITE_*`.
5. Choisir l’expéditeur sur le domaine vérifié et une vraie boîte de réponse si
   les utilisateurs doivent pouvoir répondre. L’envoi via Resend ne crée pas une
   boîte de réception pour `MAIL_REPLY_TO`.

Référence : [domaines vérifiés](https://resend.com/docs/dashboard/domains/introduction).

## Configuration locale

Dans `.env` à la racine du projet (ignoré par Git) :

```dotenv
# Garder disabled tant que les valeurs ne sont pas prêtes.
MAIL_PROVIDER=disabled
RESEND_API_KEY=
MAIL_FROM=Anivaya <notifications@votre-domaine.fr>
MAIL_REPLY_TO=support@votre-domaine.fr
APP_URL=http://127.0.0.1:5173
```

Remplacer les adresses d’exemple. Une fois la clé et le domaine prêts, passer
`MAIL_PROVIDER=resend`, puis redémarrer l’API locale. `MAIL_REPLY_TO` est facultatif.
Le mode `outbox` écrit des fichiers `.eml` locaux ; `disabled` n’envoie rien.
Sans fournisseur explicite ni serveur SMTP, le mode local par défaut est `outbox`.
Une configuration Resend/SMTP incomplète échoue sans basculer silencieusement en outbox.

Depuis la racine `front-back` :

```powershell
npm run mail:check
# Envoyer uniquement vers une adresse de test que vous contrôlez :
npm run mail:test -- --to votre-adresse@votre-domaine.fr
```

`mail:check` vérifie les valeurs localement, sans contacter Resend ni envoyer de mail.
Il ne valide donc ni la clé auprès du fournisseur ni le statut DNS. `mail:test`
envoie un seul message et ne démarre ni serveur ni base de données. Sans `--to`,
il ne fait que le diagnostic. Un fichier spécifique peut être passé avec
`--env chemin-du-fichier` ; les variables déjà définies dans le terminal ont priorité.
Les erreurs donnent un code de sortie non nul, sans afficher la clé.

Après un test accepté, vérifier la boîte de réception, les indésirables et l’état du
message dans Resend. « Accepté » ne signifie pas « livré ». Les rebonds et plaintes
restent consultables dans Resend ; aucun webhook de suivi n’est ajouté ici.

## Fiabilité et parcours à vérifier

- Resend : trois tentatives au maximum sur erreurs réseau, HTTP 429 et HTTP 5xx.
  Le contenu et la clé d’idempotence restent identiques pendant ces tentatives.
  Les délais `Retry-After` supérieurs à trois secondes arrêtent l’appel pour ne pas
  bloquer une requête utilisateur. Une erreur permanente n’est pas retentée.
- Invitations : envoi après validation de la transaction ; si le mail échoue, un
  lien manuel est rendu une seule fois à l’administration. La liste ne prétend
  pas que l’e-mail a été envoyé et n’expose pas le jeton.
- Mot de passe oublié : réponse publique identique, que le compte existe ou non.
  Après un échec d’envoi, le jeton inutilisable est retiré pour permettre une nouvelle demande.
- Rappels : les échecs restent à retenter au prochain passage. En mode désactivé
  ou recette, aucun rappel n’est marqué comme envoyé. Les préférences sont respectées.
- Les comptes de démonstration exclus et domaines `.test`, `.example`, `.invalid`,
  `.localhost` ne reçoivent aucun mail.
- Il n’y a pas de file durable pour les autres messages : après épuisement des
  tentatives, l’erreur est journalisée ; la notification n’est pas rejouée après
  redémarrage. SMTP n’est pas retenté automatiquement pour éviter les doublons.

Les [clés d’idempotence Resend](https://resend.com/docs/dashboard/emails/idempotency-keys)
sont conservées 24 heures par le fournisseur. Les tests automatisés simulent les
réponses HTTP et SMTP ; ils ne sollicitent aucun destinataire réel.

## Futur déploiement, uniquement après autorisation

Configurer les secrets dans le backend Render, jamais dans le frontend Vercel :
`MAIL_PROVIDER=resend`, `RESEND_API_KEY`, `MAIL_FROM`, éventuellement `MAIL_REPLY_TO`.
`APP_URL` doit être l’origine HTTPS publique réelle, comme `PUBLIC_SITE_URL` et
`ALLOWED_ORIGINS`. Conserver l’IA désactivée si elle ne doit pas être activée.

Le mode de recette `ANIVAYA_TESTING_PREVIEW=1` et le lancement limité
`ANIVAYA_LIMITED_LAUNCH=1` imposent actuellement mails et rappels désactivés dans
la validation de production. Une activation nécessite de quitter ces modes et de
satisfaire les autres exigences de production, notamment le contenu légal validé.
Sur Render, utiliser `REMINDERS_MODE=external` et le cron authentifié existant avec
`CRON_SECRET` ; ne jamais exposer cet appel sans authentification.

Aucune clé ni modification DNS ne suffit à activer la version publiée : la configuration
et le déploiement en ligne doivent être réalisés séparément sur instruction explicite.
