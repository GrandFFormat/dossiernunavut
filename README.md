# DossierNWT

Site citoyen **non officiel** sur l'Assemblée législative des Territoires du Nord-Ouest.
Rien à construire pour l'hébergeur : les pages et les données allégées sont dans le dépôt.

Copie de **DossierNovaScotia**. Français par défaut, anglais sous `/en/`.

## État au 23 décembre 2026

- **Affiché** : les 19 député·e·s et les 7 membres du Conseil exécutif, tirés du plan officiel de la Chambre
  (`data/saisie/plan-chambre.json`, écrit dans les données par `node scrapers/plan-chambre.js`, sans réseau).
- **Pas encore relevé** : projets de loi, votes, courriels. Le site de l'Assemblée a répondu 429 ; la lecture est
  arrêtée (`data/cache/pause.json`). Aucune donnée partielle n'est publiée.
- **Titres français des ministres** : traduits par DossierNWT (`scrapers/titres-ministres.js`), pas officiels.
- **Pages vides** : dans `gabarit.html`, `<!--SI:bills-->…<!--/SI:bills-->` ne sort que si la donnée existe,
  `<!--SANS:bills-->…<!--/SANS:bills-->` que si elle manque (aussi `votes`, `lois`, `news`). Une page vide est en
  `noindex` et hors du sitemap. Tout se rallume seul quand les données arrivent.
- **Courriels du site** : aucun cron dans `vercel.json`. À remettre quand il y aura des projets de loi :
  `/api/infolettre-envoi` (`0 14 * * *`) et `/api/weekly-digest` (`0 16 * * 1`).

## Ce que l'Assemblée publie et ce que les scrapers savent lire

| Donnée | Source | État |
|---|---|---|
| Député·e·s | plan de la Chambre (PDF) et fiche de chaque personne | lisible |
| Courriels | masqués contre les robots sur le site officiel | **jamais lus** ; lien vers la fiche |
| Photos | site officiel, tous droits réservés | lien seulement |
| Projets de loi et étapes datées | `/documents-proceedings/bills` et la fiche de chacun | lisible |
| Titre français | couverture du PDF bilingue | lisible (`scrapers/textes.js`) |
| Parrain ou marraine | Hansard de la première lecture | lisible |
| Votes nominatifs | Hansard, titre « Recorded Vote » | lisible ; un total qui ne concorde pas = vote écarté |
| Résumés IA, « En bref » | texte officiel anglais | scripts prêts, jamais lancés |
| Motions (« Quoi de neuf ») | aucun scraper | bande masquée |
| Pétitions en ligne | n'existent pas | rien |

Le site officiel dit « All rights reserved » et ne donne aucune condition de réutilisation :
la question est à poser au greffe.

## Les règles propres aux T.N.-O.

- **Aucun parti.** Gouvernement de consensus : Conseil exécutif, député·e·s ordinaires, présidence.
- **10 secondes entre deux lectures.** Le site a répondu 429 à 2-3 secondes. Au premier refus répété,
  `scrapers/nt-commun.js` s'arrête.
- La source affiche « Current step: Committee Review » sur tous les projets, même sanctionnés : ignoré.
- Dans la liste, la date de « Committee Review » est celle du **renvoi** au comité.
- La personne qui remplace quelqu'un en cours de mandat a `depuis`, l'ancienne `jusquAu`
  (`data/deputes.json`, `anciens`) : un vote va à qui siégeait ce jour-là.

## Ordre de lecture

`deputes` → `hansard` → `bills` → `textes` → résumés → En bref → `votes` → pages (`npm run refresh`).

## Couleurs

Accent `#006C9E`, foncé `#003F5E`, pâles `#D3EBF6` et `#16343F`, accent sombre `#6FBFE6`.

## Drapeaux (bascule de langue et affiche de l'accueil)

- Anglais : drapeau des T.N.-O., `commun/drapeau-tno.svg` (Wikimedia Commons, *Flag of the Northwest Territories.svg*,
  domaine public ; Commons signale que l'usage d'insignes officiels peut être encadré par d'autres lois).
- Français : drapeau franco-ténois, `commun/drapeau-franco-tenois.svg` (Wikimedia Commons, *Flag of the FrancoTenois.svg*,
  versé au domaine public par son auteur). `commun/affiche-franco-tenoise.svg` est le même, recadré en 2:1.

## Avant la mise en ligne

Dépôt GitHub, projet Vercel et variables, `scripts/supabase-tno.sql` puis
`scripts/supabase-nt-vues-projets.sql`, domaine, admin de DossierQuébec, Search Console, puis
l'horaire du robot (`.github/workflows/refresh.yml`, en commentaire).
