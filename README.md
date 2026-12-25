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

## Connexion des bénévoles avec Supabase

La connexion bénévole utilise un prénom actif et un mot de passe personnel vérifié par Supabase Auth. Les adresses e-mail restent dans Auth : une fonction Edge les retrouve à partir d'une association privée. La liste affiche uniquement les bénévoles actifs associés à un compte. Le journal de bord conserve sa propre liste de rédacteurs.

**Avant publication**, effectuer les étapes ci-dessous dans le projet Supabase indiqué dans le portail. Tant qu'elles ne sont pas terminées, les bénévoles ne pourront pas se connecter. Ne jamais placer de clé secrète, de mot de passe ou d'adresse personnelle dans le dépôt ; la clé publiable utilisée par le navigateur n'est pas secrète.

1. Dans **Authentication > Rate Limits**, activer **Enable IP address forwarding**. La fonction utilise une clé secrète fournie automatiquement à l'exécution et transmet l'adresse du visiteur à Supabase Auth pour appliquer les limites de connexion par IP. Vérifier également les limites de connexion et désactiver les inscriptions publiques dans les paramètres Auth. La fonction est destinée à Supabase hébergé derrière Cloudflare ; elle refuse les requêtes sans l'adresse IP fournie par cette infrastructure.
2. Dans le **SQL Editor**, exécuter `supabase/volunteer-auth.sql`. Ce script suppose la table `public.benevoles` avec les colonnes `id`, `prenom` et `actif`. Il refuse les prénoms actifs en double. Vérifier les règles RLS et les droits déjà présents sur cette table avant de la modifier. **Ce fichier est actuellement absent : il faudra le restaurer avant toute nouvelle installation.**
3. Créer chaque compte dans **Authentication > Users > Add user > Create new user**, avec son e-mail, un mot de passe temporaire solide et l'e-mail confirmé. Transmettre le mot de passe temporaire par un canal privé. Les utilisateurs doivent choisir un nouveau mot de passe dès leur première connexion : ce changement est proposé dans le menu, mais n'est pas imposé automatiquement.
4. Associer chaque compte à son prénom dans le **SQL Editor**, en remplaçant les deux valeurs de l'exemple ci-dessous. Exécuter une fois par bénévole ; l'e-mail doit correspondre exactement à celui du compte Auth. `SELECT INTO STRICT` signale une association introuvable ou ambiguë.

   ```sql
   do $$
   declare
     volunteer_id bigint;
     account_id uuid;
   begin
     select id into strict volunteer_id from public.benevoles
       where prenom = 'PRENOM' and actif is true;
     select id into strict account_id from auth.users
       where lower(email) = lower('adresse@example.com');
     insert into volunteer_auth_private.volunteer_accounts (benevole_id, user_id)
       values (volunteer_id, account_id)
       on conflict (benevole_id) do update set user_id = excluded.user_id;
   end $$;
   ```

5. Installer la CLI Supabase, puis depuis ce dossier lancer `supabase login` et `supabase functions deploy volunteer-login --project-ref zfhrvauwkmzpwpfwfdar --no-verify-jwt`. La fonction doit être accessible avant connexion : elle vérifie elle-même le mot de passe auprès de Supabase Auth. Les variables de clé secrète restent côté Supabase.
6. Publier les fichiers du site et tester avec un compte bénévole : prénom affiché, mauvais mot de passe refusé, connexion, changement de mot de passe puis déconnexion et reconnexion. Vérifier également qu'un bénévole inactif ne peut plus se connecter. Un changement ou une désactivation ne révoque pas nécessairement les sessions déjà ouvertes ; gérer leur révocation dans Supabase Auth si nécessaire.

Le changement de mot de passe peut nécessiter une connexion récente : si Supabase demande une nouvelle authentification, se déconnecter puis se reconnecter avant de le modifier. Il n'y a pas de récupération autonome de mot de passe dans le portail : contacter le président en cas d'oubli.

Cette connexion ne rend **pas** privés les documents du dépôt public. Les profils président, coach et C.A. conservent leurs mots de passe présents dans le code et leurs contrôles visuels ; ils ne sont pas sécurisés et permettent notamment d'afficher l'espace bénévoles. Ne pas utiliser ce site pour des informations confidentielles.
