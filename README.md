# Anivaya

Anivaya est une application web qui aide les propriétaires d’animaux à centraliser les informations de leurs compagnons, organiser leur suivi et partager les éléments utiles avec leurs proches ou des professionnels.

## Fonctionnalités principales

- **Carnet de suivi** : identité, événements, documents et rappels pour chaque animal.
- **Partage** : personnes de confiance, invitations et accès aux informations partagées.
- **Fiche d’urgence** : fiche publique accessible par QR code, avec choix des informations visibles.
- **Annuaire** : recherche de professionnels, favoris et réservations.
- **Communautés** : groupes, événements et messagerie.
- **Espace personnel** : profil, préférences, notifications et export des données.
- **Administration** : gestion des utilisateurs, des demandes et de la modération.

L’envoi d’e-mails et l’import de documents assisté par IA nécessitent la configuration de services externes. Le paiement en ligne n’est pas intégré.

## Technologies et architecture

| Partie | Technologies |
| --- | --- |
| Interface | React, TypeScript, Vite et CSS |
| API | Node.js et TypeScript |
| Données | SQLite en local, PostgreSQL pour la configuration cloud |
| Stockage cloud | Supabase Storage |

L’interface communique avec l’API, qui gère les règles métier, les autorisations et l’accès aux données. Les types et contrats communs sont regroupés dans `shared/`.

## Structure du dépôt

```text
front-back/
├── front/          # Interface web et ressources statiques
├── back/           # API, base de données, migrations et tests
├── shared/         # Types et contrats partagés
├── scripts/        # Développement et vérifications
├── deploy/         # Configuration et guides de déploiement
├── docs/           # Documentation complémentaire
├── .env.example    # Modèle de configuration locale
└── package.json    # Commandes du projet
```

## Démarrage local

### Prérequis

- Node.js **22.18 ou supérieur**, conformément à `package.json`.
- npm.

### Installation

Depuis le dossier `front-back` :

```sh
npm install
npm --prefix front install
npm --prefix back install
```

### Configuration

Copier `.env.example` vers `.env` à la racine du projet, sans écraser un fichier existant. Renseigner `ANIVAYA_DEMO_PASSWORD` pour les comptes de démonstration locaux : 8 à 256 caractères, avec une majuscule, une minuscule et un caractère spécial. Si les comptes existent déjà, conserver leur mot de passe ; leurs données et mots de passe hachés ne sont pas réinitialisés au démarrage.

Les paramètres des e-mails et de l’import IA restent optionnels. Les tests automatisés utilisent des mots de passe temporaires indépendants de la configuration locale.

Le modèle décrit les paramètres disponibles. Les clés d’API, mots de passe et autres valeurs privées doivent rester dans la configuration locale ou dans le gestionnaire de secrets de l’hébergement.

### Lancement

```sh
npm run dev
```

- Interface : <http://127.0.0.1:5173>
- API : <http://127.0.0.1:3001>

Les migrations et les données de démonstration locales sont initialisées automatiquement. Arrêter les deux services avec `Ctrl+C`.

## Vérifications

Exécuter les commandes depuis `front-back` :

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

Elles vérifient respectivement les types TypeScript, les règles de lint du frontend, les tests automatisés et la compilation de l’application.

## Documentation

- [Contrat de l’API](back/docs/API.md)
- [Configuration et exploitation en production](PRODUCTION.md)
- [Configuration de l’hébergement cloud](CLOUD-SETUP.md)

## Confidentialité des contributions

Ne pas ajouter au dépôt d’identifiants de connexion, de secrets, de données personnelles réelles, de bases locales ou de sauvegardes. Les exemples destinés au développement doivent utiliser des données fictives. Les fichiers de configuration privés et les données locales sont exclus du suivi Git par `.gitignore`.
