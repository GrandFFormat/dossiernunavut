// Les projets de loi de l'Assemblée législative du Nunavut (24 déc. 2026).
//
//   1. LA LISTE, en anglais et en français (/bills-and-legislation) : numéro, titre officiel, PDF, étapes datées.
//   2. LA COUVERTURE du PDF bilingue, deux colonnes : la session, « projet du gouvernement » et le
//      RÉSUMÉ OFFICIEL dans les deux langues. Il est repris mot pour mot, sans IA.
//      Relevé gardé dans data/couvertures.json : un PDF n'est relu que si son adresse change.
//   3. LE PARRAIN vient du Hansard de la première lecture (data/hansard.json) : la liste ne le nomme pas.
//
// Pièges de la source, vérifiés le 24 déc. 2026 :
//   • La liste ne dit pas la session. Elle est écrite sur la couverture, et contrôlée ici.
//   • /bills-and-legislation/passed répond 404 : les projets de la 1re session ne sont pas en ligne.
//   • Les titres sont imprimés EN MAJUSCULES. On rétablit la casse, sans changer un mot.
//   • Un projet de crédits ne passe pas en comité permanent : case vide, pas une donnée manquante.
//
// L'ÉTAT EST DÉDUIT de la dernière étape datée (statusDeduit), sauf la sanction, datée par la source.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { load } from 'cheerio';
import pdf from 'pdf-parse/lib/pdf-parse.js';
import { lire, document, texte, absolue, cleNom, apostropheFr, HOTE, LEGISLATURE, SESSION } from './nu-commun.js';

const INDEX = '/bills-and-legislation';
const SORTIE = 'data/bills.json';
const COUVERTURES = 'data/couvertures.json';
const lireJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf-8')) : null);

const COLONNES = { avis: 'date-of-notice', premiere: 'first-reading', deuxieme: 'second-reading', rapportPermanent: 'reported', rapportPlenier: 'reported-whole', troisieme: 'third-reading', sanction: 'date-of-assent' };

export function lignesDe(html) {
  const $ = load(html);
  const lignes = [];
  $('table tbody tr').each((_, tr) => {
    const cell = $(tr).find('td.views-field-title');
    const num = texte(cell.html()).match(/^(?:BILL|PROJET DE LOI N\S*)\s+(\d+)\b/i);
    const a = cell.find('a[href]').first();
    if (!num) return;
    const dates = {};
    for (const [cle, col] of Object.entries(COLONNES)) {
      const td = $(tr).find(`td.views-field-field-${col}`);
      if (!td.length) throw new Error(`colonne ${col} absente — le tableau a changé de forme`);
      const d = td.find('time[datetime]').attr('datetime');
      if (d) dates[cle] = d.slice(0, 10);
    }
    lignes.push({ num: +num[1], titre: texte(a.length ? a.html() : cell.html().replace(/^[\s\S]*?<br\s*\/?>/, '')), pdf: a.length ? absolue(a.attr('href')) : null, dates });
  });
  if (!lignes.length) throw new Error('aucun projet lu — le tableau a changé de forme');
  return lignes;
}

// --- La casse des titres : la source les imprime en majuscules ------------------------------------
const NOMS_PROPRES = ['Nunavut', 'Canada', 'Iqaluit', 'Inuit', 'Inuktut', 'Qulliq', 'Tribunal des droits de surface'];
const propres = (s) => NOMS_PROPRES.reduce((t, n) => t.replace(new RegExp(`(?<!\\p{L})${n}(?!\\p{L})`, 'giu'), n), s);
export function titreEn(s) {
  const petits = new Set(['to', 'the', 'and', 'of', 'for', 'in', 'on', 'a', 'an', 'or', 'by', 'with', 'respecting']);
  return propres(s.toLowerCase().replace(/[\p{L}][\p{L}’'-]*/gu, (m, i) => (i > 0 && petits.has(m) ? m : m.replace(/(^|-)(\p{L})/gu, (_, t, l) => t + (t === '-' && m.startsWith('write-') ? l : l.toUpperCase())))));
}
export function titreFr(s) {
  const t = s.toLowerCase().replace(/\bla loi(?= (?:sur|de |des |du |concernant|portant|électorale))/g, 'la Loi');
  return propres(apostropheFr(t.charAt(0).toUpperCase() + t.slice(1)));
}

// --- La couverture -------------------------------------------------------------------------------
/** Les lignes d'une colonne : mêmes hauteurs réunies, de haut en bas. */
function colonne(items) {
  const lignes = [];
  for (const i of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const l = lignes.at(-1);
    if (l && Math.abs(l.y - i.y) <= 3) l.items.push(i); else lignes.push({ y: i.y, items: [i] });
  }
  return lignes.map((l) => l.items.sort((a, b) => a.x - b.x).map((i) => i.s).join('').replace(/\s+/g, ' ').trim());
}
async function pagesDe(octets, combien) {
  const pages = [];
  await pdf(octets, { max: combien, pagerender: async (p) => {
    const items = (await p.getTextContent()).items.map((i) => ({ x: i.transform[4], y: i.transform[5], s: i.str }));
    // La colonne française ne commence pas toujours au milieu de la page : son premier mot dit où elle est.
    const debut = items.filter((i) => /^(Le présent|La présente|Le projet|Le\s*$)/.test(i.s) && i.x > 200).map((i) => i.x);
    const bord = (debut.length ? Math.min(...debut) : 306) - 4;
    pages.push({ gauche: colonne(items.filter((i) => i.x < bord)), droite: colonne(items.filter((i) => i.x >= bord)) });
    return '';
  } });
  return pages;
}
function resumeDe(lignes, titre) {
  const i = lignes.indexOf(titre);
  if (i < 0) return null;
  const mots = [];
  for (const l of lignes.slice(i + 1)) {
    if (/^(Date|Reported|1st|1re|2nd|3rd|BILL|Commissioner|Eva )/.test(l) || /[\u1400-\u167F]/.test(l)) break;
    if (l) mots.push(l.replace(/^[•\uF0B7·]\s*/, ''));
  }
  return mots.join(' ').replace(/\s+/g, ' ').replace(/’\s+/g, '’').replace(/\s+([.,)])/g, '$1').replace(/(\p{L})- (?=\p{Ll})/gu, '$1-').trim() || null;
}
export async function lireCouverture(octets) {
  // Le résumé est sur la couverture, sauf quand elle est pleine : alors en page 2 (projet n° 4).
  const pages = await pagesDe(octets, 2);
  const tout = [...pages[0].gauche, ...pages[0].droite].join(' ');
  const ORD = { FIRST: 1, SECOND: 2, THIRD: 3, FOURTH: 4, FIFTH: 5, SIXTH: 6, SEVENTH: 7, EIGHTH: 8 };
  const trouve = (cote, titre) => resumeDe(pages[0][cote], titre) ?? (pages[1] ? resumeDe(pages[1][cote], titre) : null);
  return {
    session: ORD[tout.match(/(\w+) SESSION/)?.[1]] ?? null,
    legislature: ORD[tout.match(/(\w+) LEGISLATIVE ASSEMBLY/)?.[1]] ?? null,
    gouvernement: /GOVERNMENT BILL/.test(tout),
    num: +(tout.match(/\bBILL (\d+)/)?.[1] ?? 0) || null,
    resumeEn: trouve('gauche', 'Summary'), resumeFr: trouve('droite', 'Résumé'),
  };
}

const JOUR_FR = (d) => { const [a, m, j] = d.split('-').map(Number); return `${j === 1 ? '1er' : j} ${['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][m - 1]} ${a}`; };
const JOUR_EN = (d) => { const [a, m, j] = d.split('-').map(Number); return `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]} ${j}, ${a}`; };
function etat(d) {
  if (d.sanction) return ['sanctionne', `Sanctionné le ${JOUR_FR(d.sanction)}`, `Received assent on ${JOUR_EN(d.sanction)}`, false, 5];
  if (d.troisieme) return ['encours', `Adopté en troisième lecture le ${JOUR_FR(d.troisieme)}, en attente de la sanction`, `Passed third reading on ${JOUR_EN(d.troisieme)}, awaiting assent`, true, 5];
  if (d.rapportPlenier) return ['encours', `Rapport du comité plénier le ${JOUR_FR(d.rapportPlenier)}`, `Reported from Committee of the Whole on ${JOUR_EN(d.rapportPlenier)}`, true, 4];
  if (d.rapportPermanent) return ['encours', `Rapport du comité permanent le ${JOUR_FR(d.rapportPermanent)}`, `Reported from standing committee on ${JOUR_EN(d.rapportPermanent)}`, true, 3];
  if (d.deuxieme) return ['encours', `Adopté en deuxième lecture le ${JOUR_FR(d.deuxieme)}`, `Passed second reading on ${JOUR_EN(d.deuxieme)}`, true, 2];
  if (d.premiere) return ['encours', `Déposé en première lecture le ${JOUR_FR(d.premiere)}`, `Introduced at first reading on ${JOUR_EN(d.premiere)}`, true, 1];
  return ['encours', 'Avis donné, pas encore déposé en première lecture', 'Notice given, not yet introduced at first reading', false, null];
}

async function main() {
  const en = lignesDe(await lire(INDEX));
  const fr = new Map(lignesDe(await lire(`/fr${INDEX}`)).map((l) => [l.num, l]));
  const nums = en.map((l) => l.num).sort((a, b) => a - b);
  if (new Set(nums).size !== nums.length) throw new Error('un numéro de projet paraît deux fois : nouvelle session ? — on n’écrit rien');
  const trous = Array.from({ length: nums.at(-1) }, (_, i) => i + 1).filter((n) => !nums.includes(n));
  console.log(`${en.length} projets, n° ${nums[0]} à ${nums.at(-1)}${trous.length ? ` ⚠ absents de la liste officielle : ${trous.join(', ')}` : ', sans trou'}`);

  const couvertures = lireJson(COUVERTURES) ?? {};
  let lues = 0;
  for (const l of en) {
    if (!l.pdf || couvertures[l.num]?.pdf === l.pdf) continue;
    const c = await lireCouverture(await document(l.pdf));
    if (c.num !== l.num) throw new Error(`n° ${l.num} : la couverture dit « ${c.num} » — on n’écrit rien`);
    if (c.legislature !== LEGISLATURE || c.session !== SESSION) throw new Error(`n° ${l.num} : couverture ${c.legislature}(${c.session}), attendu ${LEGISLATURE}(${SESSION}). Nouvelle session : mettre nu-commun.js à jour et archiver l’ancienne`);
    if (!c.resumeEn || !c.resumeFr) { console.log(`  ⚠ n° ${l.num} : résumé officiel illisible (${c.resumeEn ? 'français' : 'anglais'})`); }
    couvertures[l.num] = { pdf: l.pdf, ...c }; lues++;
    writeFileSync(COUVERTURES, JSON.stringify(couvertures, null, 1) + '\n');
  }

  const { deputes = [], anciens = [] } = lireJson('data/deputes.json') ?? {};
  const tous = [...deputes, ...anciens];
  const parrains = Object.assign({}, ...Object.values(lireJson('data/hansard.json')?.seances ?? {}).map((s) => s.parrains ?? {}));
  const ancien = lireJson(SORTIE);
  const bills = en.map((l) => {
    const f = fr.get(l.num), c = couvertures[l.num] ?? {}, dates = { ...l.dates };
    dates.comite = dates.rapportPlenier ?? dates.rapportPermanent; if (!dates.comite) delete dates.comite;
    const [status, note, noteEn, statusDeduit, step] = etat(dates);
    const imprime = parrains[l.num] ?? null;
    const nomDe = (n) => cleNom(n).split(' ').pop();
    const memes = imprime ? tous.filter((d) => cleNom(d.name) === cleNom(imprime)) : [];
    const parrain = memes[0] ?? (imprime && tous.filter((d) => nomDe(d.name) === nomDe(imprime)).length === 1 ? tous.find((d) => nomDe(d.name) === nomDe(imprime)) : null);
    if (imprime && !parrain) console.log(`  ⚠ n° ${l.num} : parrain « ${imprime} » sans jonction`);
    return {
      id: LEGISLATURE * 100000 + SESSION * 1000 + l.num, num: l.num, legislature: LEGISLATURE, introSession: SESSION,
      type: c.gouvernement ? 'gouvernement' : null,
      title: f ? titreFr(f.titre) : null, titleEn: titreEn(l.titre), titleCatalogue: l.titre, titleFrOfficiel: Boolean(f),
      status, statusDeduit, step, note, noteEn,
      presentedOn: dates.premiere ?? null, lastActivity: Object.values(dates).sort().pop() ?? null, dates,
      url: l.pdf ?? HOTE + '/fr' + INDEX, urlEn: l.pdf ?? HOTE + INDEX, urlFiche: HOTE + INDEX, urlTexte: l.pdf, sansTexte: !l.pdf,
      sponsor: parrain?.officiel ?? null, sponsorImprime: imprime, sponsorSlug: parrain?.slug ?? null, sponsorCle: parrain?.cle ?? null,
      summary: c.resumeFr ? apostropheFr(c.resumeFr) : null, summaryEn: c.resumeEn ?? null, summaryAiGenerated: false,
      ...(c.resumeFr ? { summarySource: 'résumé officiel imprimé sur la couverture du projet de loi', summarySourceEn: 'official summary printed on the cover of the bill' } : {}),
    };
  });
  if (ancien?.legislature === LEGISLATURE && ancien?.session === SESSION && ancien.bills.length > bills.length) throw new Error(`${bills.length} projets contre ${ancien.bills.length} hier — on n’écrase pas`);
  writeFileSync(SORTIE, JSON.stringify({
    source: HOTE + INDEX, legislature: LEGISLATURE, session: SESSION, scrapedAt: new Date().toISOString(),
    avis: 'Projets de loi lus sur assembly.nu.ca. Le résumé est celui de la couverture officielle bilingue. Le parrain vient du Hansard de la première lecture. L’état est déduit de la dernière étape datée quand statusDeduit vaut true.',
    count: bills.length, numerosAbsents: trous, bills,
  }, null, 1) + '\n');
  const n = (f) => bills.filter(f).length;
  console.log(`  ${lues} couvertures lues · sanctionnés ${n((b) => b.status === 'sanctionne')} · en cours ${n((b) => b.status === 'encours')} · parrain ${n((b) => b.sponsor)}/${bills.length} · résumé français ${n((b) => b.summary)} · résumé anglais ${n((b) => b.summaryEn)}`);
}
if (process.argv[2] === '--essai') {
  const l = lignesDe(readFileSync(process.argv[3], 'utf-8')), f = lignesDe(readFileSync(process.argv[4], 'utf-8'));
  for (const x of l) console.log(x.num, titreEn(x.titre), '|', titreFr(f.find((y) => y.num === x.num).titre), JSON.stringify(x.dates));
  for (const p of process.argv.slice(5)) console.log(await lireCouverture(readFileSync(p)));
} else main().catch((e) => { console.error('bills.js :', e.message); process.exitCode = 1; });
