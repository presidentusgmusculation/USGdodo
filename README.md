# USG Musculation — regroupement local

Ce dossier regroupe les cinq dépôts GitHub actuels dans le dépôt public [USGdodo](https://github.com/presidentusgmusculation/USGdodo). Chaque projet reste dans son propre sous-dossier afin de conserver ses fichiers et ses chemins relatifs.

Le portail publié est accessible à l’adresse <https://presidentusgmusculation.github.io/USGdodo/>.

## Arborescence

- `index.html` : redirection vers le portail principal.
- `structureglobale/` : portail de connexion et main courante.
- `planning-coach/` : planning hebdomadaire des coachs.
- `dimanches/` : rotation des dimanches, avec ses propres données dans `data.json`.
- `organisation-USG/` : centre documentaire et formulaires.
- `documentsUSG/` : documents partagés par le portail.

Le portail se trouve dans `structureglobale/index.html`. Ses liens vers les applications et documents regroupés pointent vers les copies locales.

## Essai en local

Pour que les pages puissent charger leurs fichiers JSON, lancez un serveur HTTP depuis ce dossier, par exemple dans PowerShell :

```powershell
py -m http.server 8000
```

Ouvrez ensuite `http://localhost:8000/` dans le navigateur.

## Synchronisation GitHub

Les lectures et écritures des applications sont regroupées dans `presidentusgmusculation/USGdodo` : la main courante utilise `structureglobale/main-courante/journal.json`, la rotation des dimanches utilise `dimanches/data.json`, et le planning utilise `planning-coach/data/planning.json`. La publication du planning enregistre aussi sa page dans `planning-coach/index.html`. Les fonctions d’écriture nécessitent un jeton GitHub ayant les permissions adaptées sur `USGdodo`.

Depuis le portail, le président peut ajouter des liens PDF aux sections « Réunions », « Documents du C.A. », « Documents utiles » des bénévoles et des coachs, « Documents Cadres » et « Documents coachs ». Les fichiers doivent d’abord être ajoutés à `documentsUSG` sur GitHub, puis sélectionnés dans la liste du formulaire. Si nécessaire, renseignez le jeton et actualisez la liste. Les liens sont enregistrés dans `structureglobale/documents-ca.json` avec un jeton GitHub autorisé à modifier le contenu du dépôt.

Le « Journal de bord » est accessible à tous les profils : chacun peut créer un sujet ou y répondre en choisissant son prénom. L’heure est enregistrée automatiquement. Chaque rédacteur doit disposer de son propre jeton GitHub autorisé à écrire dans le dépôt ; le premier enregistrement crée `structureglobale/journal-bord.json`. L’interface réserve la modification des messages au président, mais cette restriction n’est pas sécurisée : toute personne disposant d’un jeton d’écriture peut modifier les fichiers du dépôt, y compris les messages. Ne partagez pas les jetons et ne publiez aucune information confidentielle ou personnelle.

Si l’API GitHub est momentanément inaccessible, le journal affiche la dernière version publiée du site, qui peut être en retard, et réessaie automatiquement. Les modifications restent soumises à une lecture préalable de la version courante sur GitHub.

L’historique d’entretien de la salle est accessible depuis l’espace coachs aux profils président et coach. Les nouvelles actions sont enregistrées uniquement dans le navigateur et sur l’appareil utilisés ; elles ne sont pas synchronisées entre utilisateurs. La page permet de les exporter et de les importer.

Les espaces affichent la date de leur dernière mise à jour. Les ajouts faits depuis le portail mettent cette date à jour directement; les changements poussés sur GitHub sont suivis par l’action `.github/workflows/update-space-dates.yml`, qui nécessite l’autorisation `contents: write` pour le dépôt.

Le portail statique masque certains contenus selon le profil, mais cette vérification dans le navigateur ne constitue pas une protection réelle. Toute donnée ou tout document publié sur un site public reste accessible par son URL directe.
