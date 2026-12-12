# Planning hebdomadaire des coachs

Cette application est conservée dans son propre dossier au sein du regroupement local.

## Fonctionnement

- La page charge les données de `data/planning.json`.
- Le bouton « Dimanches » ouvre l’application distincte `../dimanches/`, qui utilise son propre fichier `data.json`.
- Les deux applications ne partagent pas actuellement leurs données.
- « Publier GitHub » publie le planning dans `presidentusgmusculation/USGdodo`, sous `planning-coach/data/planning.json` et `planning-coach/index.html`. La configuration enregistrée du dépôt `planning-coach` est migrée automatiquement vers ces chemins.
- Les scripts serveur et de synchronisation utilisent les mêmes cibles par défaut. Ils requièrent un `GITHUB_TOKEN` autorisé à écrire dans `USGdodo`.

## Utilisation locale

Depuis le dossier `final`, lancez un serveur HTTP, par exemple avec `py -m http.server 8000`, puis ouvrez `http://localhost:8000/planning-coach/`.

## Fichiers

- `index.html` : interface du planning.
- `data/planning.json` : données du planning.
- `scripts/sync-planning.js` et `server.js` : utilitaires de synchronisation.

Les paramètres de publication et les identifiants restent à configurer séparément. N’inscrivez pas de mots de passe ou de jetons d’accès dans les fichiers publiés.
