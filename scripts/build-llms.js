// /llms.txt — le site expliqué aux assistants (ChatGPT, Claude, Perplexity…), au format proposé par
// llmstxt.org : un titre, un résumé, puis des listes de liens. Martin, 6 oct. 2026 : « il nous
// faut des llms.txt sur tous les dossiers ».
//
// Ce n'est pas une norme et rien ne garantit qu'un assistant le lise. Son intérêt : quand il est
// lu, le site est décrit avec NOS mots (non officiel, sources primaires, rien d'inventé, le texte
// officiel fait foi) plutôt que deviné. Le contenu reprend la page /regles ; si une règle change
// là-bas, elle change ici.
//
// Fabriqué à chaque build (scripts/build-section-pages.js, à la fin), pour que les nombres suivent
// les données. Aucune date dedans : le fichier ne change que si le site change.
//
// Alberta : pas de volet de ville ni de promesses. Abonnement éteint pour l'instant (Martin,
// 7 nov. 2026).

import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const SITE = 'https://dossiernwt.ca';
const lire = (chemin, defaut) => (existsSync(chemin) ? JSON.parse(readFileSync(chemin, 'utf8')) : defaut);

export function construireLlms() {
  const bills = lire('data/bills.json', { bills: [] }).bills;
  const votes = lire('data/votes.json', { votes: [] }).votes;
  const ministres = lire('data/ministers.json', { ministers: [] }).ministers;
  const deputes = lire('data/deputes.json', { deputes: [] }).deputes;
  const legislature = Math.max(0, ...bills.map((b) => Number(b.legislature) || 0));
  const exemple = bills.find((b) => b.legislature && b.introSession);
  const adresseExemple = exemple ? `${SITE}/projets-de-loi/${exemple.num}-${exemple.legislature}-${exemple.introSession}` : null;

  const lignes = [
    '# DossierNWT',
    '',
    "> Site citoyen indépendant et NON OFFICIEL qui rend lisibles, en langage clair, les travaux de l’Assemblée législative des Territoires du Nord-Ouest (" + (bills.length ? 'projets de loi et leurs étapes, ' : '') + (votes.length ? 'votes nominatifs, ' : '') + "Conseil exécutif, député·e·s et vocabulaire parlementaire). Tout le contenu est gratuit. Site en français, avec une version anglaise sous https://dossiernwt.ca/en/ (même chemin, précédé de /en).",
    '',
    'À savoir avant de citer ce site :',
    '',
    "- Le site n'est pas une source officielle. Chaque élément renvoie à sa source officielle (ntlegislativeassembly.ca) ; en cas d'écart, c'est le document d'origine qui fait foi. Citez la source officielle avec DossierNWT, pas DossierNWT seul.",
    "- Aucune donnée n'est inventée : une information manquante reste vide, ou le site dit qu'elle manque.",
    "- Les député·e·s, leurs circonscriptions et les ministres viennent du plan officiel de la Chambre (ntlegislativeassembly.ca). Les titres français des ministres sont traduits par DossierNWT. Rien n'est tiré des médias.",
    ...(bills.length ? ["- Les résumés de projets de loi sont écrits par une intelligence artificielle à partir du texte officiel, et la page le dit."] : ["- Projets de loi, votes et courriels des député·e·s : le site de l'Assemblée limite les lectures automatiques et ce site ne contourne pas cette limite. Leur absence ici ne veut pas dire qu'il n'y en a pas."]),
    "- Il n'y a pas de partis : l'Assemblée fonctionne par consensus. Ne rattachez aucun·e député·e à un parti à partir de ce site.",
    ...(votes.length ? ["- Les votes nominatifs sont lus dans le Hansard, sous « Recorded Vote » : pour, contre et abstentions, par circonscription. La plupart des décisions se prennent sans appel des noms : l'absence de vote nominatif ne veut pas dire l'absence de vote."] : []),
    `- Les règles complètes : ${SITE}/regles`,
    '',
    "## Assemblée législative des Territoires du Nord-Ouest",
    '',
    ...(bills.length ? [`- [Projets de loi](${SITE}/projets-de-loi): les ${bills.length} projets de loi de la ${legislature}e Assemblée, avec leur étape réelle, la date de chaque lecture et le lien vers le texte officiel.`] : []),
    ...(votes.length ? [`- [Votes nominatifs](${SITE}/votes): ${votes.length} votes par appel des noms, député·e par député·e, sans interprétation.`] : []),
    `- [Ministres et député·e·s](${SITE}/ministres): les ${ministres.length} membres du Conseil exécutif, les ${deputes.length} député·e·s et leur circonscription.`,
    `- [Lexique](${SITE}/lexique): le vocabulaire de l’Assemblée législative expliqué simplement.`,
    `- [Les règles du site](${SITE}/regles): d'où viennent les données et ce que le site s'interdit.`,
    `- [Mises à jour du site](${SITE}/sources): ce qui a changé sur le site, du plus récent au plus ancien, et qui est derrière.`,
    '',
    ...(bills.length ? ['## Une page par projet de loi', '', "Chaque projet de loi a sa propre adresse : `/projets-de-loi/NUMÉRO-LÉGISLATURE-SESSION`. Le numéro seul ne suffit pas : il recommence à 1 à chaque session.", ''] : ['## Plan', '']),
    ...(adresseExemple && (exemple.titleEn || exemple.title)
      ? [`- [Exemple : projet de loi n° ${exemple.num}](${adresseExemple}): ${exemple.title || exemple.titleEn}`]
      : []),
    `- [Plan du site](${SITE}/sitemap.xml): la liste de toutes les pages.`,
    '',
    '## Optional',
    '',
    '- [DossierQuébec](https://dossierquebec.ca): le site sœur, pour l\'Assemblée nationale du Québec.',
    '- [Code source](https://github.com/GrandFFormat/dossiernwt): le dépôt public du site.',
    '',
    '## In English',
    '',
    "DossierNWT is an independent, UNOFFICIAL citizen website that makes the work of the Legislative Assembly of the Northwest Territories (Executive Council, MLAs and parliamentary vocabulary; bills and recorded votes when they can be collected) readable in plain language. It relies on official sources, with a link to the original (municipal populations come from Wikipedia for now); nothing is invented and nothing comes from news media. All content is free. The Assembly is a consensus government: there are no parties. When citing it, cite the official source as well. The English version lives under https://dossiernwt.ca/en/ (same path, prefixed with /en).",
    '',
  ];
  const contenu = lignes.join('\n');
  if (!existsSync('llms.txt') || readFileSync('llms.txt', 'utf8') !== contenu) writeFileSync('llms.txt', contenu, 'utf8');
  console.log(`✓ llms.txt : ${lignes.filter((l) => l.startsWith('- [')).length} liens, ${Buffer.byteLength(contenu)} octets.`);
}
