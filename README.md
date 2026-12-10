# Backend de ÇA DIT QUOI ?

API NestJS, TypeScript et Prisma sur PostgreSQL 17. Utiliser Node.js 24 LTS ou Node.js 22.12+.

Depuis la racine du projet, copier `.env.example` vers `.env`, choisir la valeur de `POSTGRES_PASSWORD`, puis lancer `docker compose up -d postgres`.

Depuis `backend/` :

```bash
cp .env.example .env
# Adapter DATABASE_URL au mot de passe et au port PostgreSQL.
npm ci
npm run db:deploy
npm run db:seed
npm run start:dev
```

Encoder les caractères réservés du mot de passe dans `DATABASE_URL`. Depuis l’hôte, utiliser `localhost`. Depuis un conteneur du même réseau Compose, utiliser `postgres`.

- [Swagger](http://localhost:3000/api/docs) et [contrat OpenAPI JSON](http://localhost:3000/api/docs-json).
- [Santé de l’API et de PostgreSQL](http://localhost:3000/api/v1/health).
- `npm run build` puis `npm start` pour lancer le JavaScript compilé.
- `npm run db:migrate -- --name nom_de_la_migration` pour créer une migration après modification du schéma.

Le seed est rejouable et initialise les six modes et les définitions de badges. Il faut publier au moins trois questions faciles, quatre moyennes et trois difficiles dans un mode pour commencer une partie. Chaque question doit avoir au moins deux options et une seule bonne réponse. Le mode Plats nécessite aussi une image. Le défi quotidien sélectionne ses questions parmi les modes actifs. La banque éditoriale de 300 questions et son interface de gestion sont prévues à l’étape Administration/contenu.

## Recherche IA de questions

Le fournisseur actif se choisit avec `AI_RESEARCH_PROVIDER` (`gemini` ou `openai`). Pour Gemini, renseigner `GEMINI_API_KEY`; le modèle par défaut est `gemini-3.8-flash`. Pour OpenAI, renseigner `OPENAI_API_KEY`; le modèle se choisit avec `OPENAI_RESEARCH_MODEL`. La clé reste côté backend et ne doit pas être publiée dans l’application mobile ou le navigateur.

Gemini utilise Google Search Grounding pour rechercher les sources et renvoie les questions en JSON structuré. La recherche Google a ses propres quotas et peut être facturée selon le projet et l’offre Google AI utilisée.

## Tests

```bash
npm run check
npm run format:check
npm test
TEST_DATABASE_URL='postgresql://ca_dit_quoi_user:MOT_DE_PASSE@localhost:5432/ca_dit_quoi' npm run test:e2e
```

Les tests de bout en bout appliquent les migrations et le seed dans un schéma temporaire distinct sous PostgreSQL, puis le suppriment. Le compte PostgreSQL doit avoir le droit de créer ce schéma. Les questions fictives utilisées par les tests restent dans ce schéma.

`TRUST_PROXY_HOPS` vaut `0` par défaut. La limitation de débit utilise un compteur en mémoire par instance. En production, configurer cette valeur selon le nombre de proxies de confiance afin que le compteur utilise l’adresse du client. Le trafic externe doit passer par HTTPS.
