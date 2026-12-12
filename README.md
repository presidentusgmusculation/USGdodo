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

Les fonctions de publication et de synchronisation des applications gardent leurs réglages d’origine et continuent donc à cibler leurs dépôts actuels (`structureglobale`, `planning-coach` et `dimanches`). Elles ne publient pas automatiquement dans `USGdodo`.

Le portail statique masque certains contenus selon le profil, mais cette vérification dans le navigateur ne constitue pas une protection réelle. Toute donnée ou tout document publié sur un site public reste accessible par son URL directe.
