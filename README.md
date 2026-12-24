# DossierNunavut

Site citoyen **non officiel** sur l'Assemblée législative du Nunavut.
Rien à construire pour l'hébergeur : les pages et les données allégées sont dans le dépôt.

Copie de **DossierNBrunswick**, avec la couche « gouvernement de consensus » de **DossierNWT**.
Français par défaut, anglais sous `/en/`. Pas de traduction automatique en langue inuite.

## Ce que l'Assemblée publie et ce que les scrapers lisent

| Donnée | Source (assembly.nu.ca) | État |
|---|---|---|
| Député·e·s, ministres, courriels | `/members/mla` et `/fr/members/mla`, puis chaque fiche | lisible, dans les deux langues |
| Photos | mêmes fiches | **pas copiées** : à confirmer avec le greffe |
| Projets de loi et étapes datées | `/bills-and-legislation` et `/fr/bills-and-legislation` | lisible |
| Résumé officiel bilingue | première ou deuxième page du PDF de chaque projet | lisible, repris mot pour mot |
| « En bref » | écrit par IA à partir du résumé officiel | `data/bills-enbref.json` |
| « En détail » | points écrits par IA à partir du texte complet, dans une session, jamais par le robot | `data/bills-details.json` |
| Parrain ou marraine | Hansard de la première lecture (`/hansard`, « Blues » non révisés) | lisible |
| Motions (« Quoi de neuf ») | intertitres du même Hansard | lisible |
| Votes nominatifs | Hansard | **aucun trouvé** : main levée. `hansard.js` échoue exprès s'il en paraît un |
| Projets de la 1re session | `/bills-and-legislation/passed` répond 404 | absents |
| Lois adoptées (« Loi + ») | nunavutlegislation.ca | **jamais lu** : son robots.txt interdit les outils d'IA |

## Les conditions d'utilisation

Sous la liste des projets de loi (lu le 24 décembre 2026) : « The material on this site may be reproduced, in whole
or in part and by any means, without further permission from the Office of the Legislative Assembly. » Il ne faut pas
laisser croire que l'Assemblée répond de l'exactitude, ni qu'elle appuie le site. La page `/regles` et le pied de page
le disent.

## Les règles propres au Nunavut

- **Aucun parti.** Gouvernement de consensus : Conseil exécutif, député·e·s, présidence.
- **10 secondes entre deux lectures**, une à la fois. Au premier 429, tout s'arrête (`data/cache/pause.json`).
- La liste ne dit pas la session : elle est lue sur la couverture. **Nouvelle session** : `bills.js` refuse d'écrire et
  le dit ; mettre `LEGISLATURE`, `SESSION` et `DEBUT_SESSION` à jour dans `scrapers/nu-commun.js`.
- Les titres sont imprimés en majuscules : `titreFr()` et `titreEn()` remettent la casse, sans changer un mot. Un nom
  propre nouveau s'ajoute à `NOMS_PROPRES`.
- Un projet de crédits ne passe pas en comité permanent : la case vide est normale.
- **Loi +** : ne jamais la remplir à partir du projet déposé, seulement du texte adopté.

## Pages vides

Dans `gabarit.html`, `<!--SI:bills-->…<!--/SI:bills-->` ne sort que si la donnée existe, `<!--SANS:bills-->` que si elle
manque (aussi `votes`, `lois`, `news`). Une page vide est en `noindex` et hors du sitemap. Tout se rallume seul.

## Ordre de lecture

`deputes` → `hansard` → `bills` → « En bref » → pages (`npm run refresh`). Une semaine sans nouveauté : environ 35 lectures.

## Couleur et drapeaux

Un seul accent : le violet `#6B2D8C` (pâle `#EBDDF3`, sur fond sombre `#CFA3E6`), celui de la saxifrage, fleur officielle.
`node scripts/fabriquer-images.mjs` refait l'icône et l'image de partage. L'affiche de l'accueil est un drapeau : celui du
Nunavut en anglais (domaine public), le franco-nunavois en français (Marc pasquin, **CC BY-SA 3.0, crédit obligatoire** :
il est dans `/sources`).

## Avant la mise en ligne

Projet Vercel et variables, `scripts/supabase-nunavut.sql` puis `scripts/supabase-nu-vues-projets.sql`, domaine, admin de
DossierQuébec, Search Console, puis l'horaire du robot (`.github/workflows/refresh.yml`, le lundi, en commentaire).
Les crons de courriels ne sont pas dans `vercel.json` : `/api/infolettre-envoi` (`0 14 * * *`) et `/api/weekly-digest` (`0 16 * * 1`).
