# DATENZA

Application d'analyse de données en français : import de fichiers (CSV, Excel, Google Sheets, adresse web),
nettoyage, tableaux croisés, graphiques, carte de Côte d'Ivoire, prévisions, tests statistiques, assistant IA
et exports (Excel, PowerPoint, Word). Disponible sur le web, en application installable (PWA) et sur Android (Capacitor).

## Démarrer en local

Node.js 22 est recommandé (c'est la version utilisée par les vérifications automatiques).

```bash
npm install
npm run dev
```

L'application est servie sur http://localhost:3000.

## Variables d'environnement

À placer dans `.env.local` (jamais versionné) et dans les réglages du projet Vercel.

| Variable | Rôle |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Adresse du projet Supabase (comptes, projets enregistrés) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Clé publique Supabase |
| `SUPABASE_SECRET_KEY` | Clé secrète Supabase, côté serveur uniquement (liens de partage, limites d'appels par adresse IP) |
| `GEMINI_API_KEY`, `GROQ_API_KEY`, `MISTRAL_API_KEY`, `OPENROUTER_API_KEY` | Fournisseurs de l'assistant IA (au moins une clé) |
| `IA_QUOTA_JOURNALIER` | Nombre de questions IA par compte et par jour (facultatif) |
| `NEXT_PUBLIC_SITE_URL` | Adresse publique du site, pour les aperçus de liens partagés (facultatif sur Vercel) |
| `SOURCES_LOCALES_AUTORISEES` | `1` pour accepter `http://localhost` comme source, **en développement uniquement** |

## Base de données

Dans Supabase : SQL Editor → New query → coller tout le contenu de `supabase/schema.sql` → Run.
Le script peut être relancé sans risque : il ne supprime aucune donnée.

## Vérifications

Les mêmes contrôles tournent sur GitHub à chaque envoi (`.github/workflows/verifications.yml`) :

```bash
npx tsc --noEmit -p .
```

```bash
npx eslint . --max-warnings=0
```

```bash
npm test
```

```bash
npm run build
```

## Application Android

L'APK est construit par le workflow `Build Android APK` (onglet Actions de GitHub, lancement manuel ou à chaque
envoi sur `main`). En local :

```bash
npx cap sync android
```

```bash
cd android && ./gradlew assembleDebug
```
