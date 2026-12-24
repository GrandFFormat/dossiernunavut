// Les projets de loi de l'Assemblée législative des Territoires du Nord-Ouest (23 déc. 2026).
//
//   1. LA LISTE (/documents-proceedings/bills, paginée) : numéro, « 67 - 20(1) », titre, étapes datées.
//   2. LA FICHE de chaque projet : les huit étapes du comité, le PDF bilingue du texte.
//   3. LE PARRAIN vient du Hansard (data/hansard.json) : la fiche ne le nomme pas.
//
// Quatre pièges de cette source, vérifiés le 23 déc. 2026 :
//   • « Current step: Committee Review » s'affiche sur TOUS les projets, même sanctionnés : ignoré.
//   • Dans la liste, « Committee Review – Completed on … » est la date du RENVOI au comité permanent,
//     pas la fin de l'étude. Seule la fiche distingue le renvoi du rapport.
//   • L'adresse d'une fiche porte parfois « -0 » ou « -1 » : elle se lit, elle ne se construit jamais.
//   • La liste française ne montre que 3 projets sur 67. Le titre français officiel est sur la
//     couverture du PDF, bilingue (textes.js le lit).
//
// L'ÉTAT EST DÉDUIT des étapes datées (statusDeduit), sauf la sanction, que la source date elle-même.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { load } from 'cheerio';
import { lire, texte, absolue, dateNT, cleNom, apostropheFr, HOTE, LEGISLATURE, SESSION } from './nt-commun.js';

const INDEX = '/documents-proceedings/bills';
const SORTIE = 'data/bills.json';
const FICHES = 'data/bills-fiches.json';
const lireJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf-8')) : null);

export function lignesDe(html) {
  const $ = load(html);
  const lignes = [];
  $('table tbody tr').each((_, tr) => {
    const m = texte($(tr).find('.views-field-field-bill-number').html()).match(/^(\d+)\s*-\s*(\d+)\((\d+)\)$/);
    const a = $(tr).find('.views-field-title a[href]').first();
    if (!m || !a.length) return;
    lignes.push({
      num: +m[1], legislature: +m[2], session: +m[3], titre: texte(a.html()), fiche: absolue(a.attr('href')),
      etapes: texte($(tr).find('.visually-hidden').html()).replace(/^.*?Steps:\s*/, ''),
    });
  });
  return { lignes, derniere: (n) => !$(`.pager a[href*="page=${n + 1}"]`).length };
}

export function lireFiche(html) {
  const $ = load(html);
  const etapes = {};
  $('.bills-and-legislation--date-progress').each((_, e) => {
    const nom = texte($(e).find('.bills-and-legislation--date-progress--label').first().html());
    etapes[nom] = dateNT(texte($(e).find('.bills-and-legislation--date-progress--status').first().html()));
  });
  if (!('First Reading' in etapes)) throw new Error('la fiche n’a plus ses étapes — la page a changé de forme');
  return { h1: texte($('h1').first().html()), etapes, pdf: absolue($('.field--name-field-bill-full-text a[href]').first().attr('href')) };
}

const JOUR_FR = (d) => { const [a, m, j] = d.split('-').map(Number); return `${j === 1 ? '1er' : j} ${['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][m - 1]} ${a}`; };
const JOUR_EN = (d) => { const [a, m, j] = d.split('-').map(Number); return `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]} ${j}, ${a}`; };
function etat(d) {
  if (d.sanction) return ['sanctionne', `Sanctionné le ${JOUR_FR(d.sanction)}`, `Received assent on ${JOUR_EN(d.sanction)}`, false, 5];
  if (d.troisieme) return ['encours', `Adopté en troisième lecture le ${JOUR_FR(d.troisieme)}, en attente de la sanction`, `Passed third reading on ${JOUR_EN(d.troisieme)}, awaiting assent`, true, 5];
  if (d.sortiPlenier) return ['encours', `Rapport du comité plénier le ${JOUR_FR(d.sortiPlenier)}`, `Reported from Committee of the Whole on ${JOUR_EN(d.sortiPlenier)}`, true, 4];
  if (d.rapport) return ['encours', `Renvoyé au comité plénier le ${JOUR_FR(d.rapport)}`, `Reported to Committee of the Whole on ${JOUR_EN(d.rapport)}`, true, 3];
  if (d.renvoi) return ['encours', `En comité permanent depuis le ${JOUR_FR(d.renvoi)}`, `In standing committee since ${JOUR_EN(d.renvoi)}`, true, 3];
  if (d.deuxieme) return ['encours', `Adopté en deuxième lecture le ${JOUR_FR(d.deuxieme)}`, `Passed second reading on ${JOUR_EN(d.deuxieme)}`, true, 2];
  if (d.premiere) return ['encours', `Déposé en première lecture le ${JOUR_FR(d.premiere)}`, `Introduced at first reading on ${JOUR_EN(d.premiere)}`, true, 1];
  return ['encours', 'Inscrit à la liste de l’Assemblée, aucune étape datée', 'Listed by the Assembly, no stage dated yet', false, null];
}

async function main() {
  const lignes = [];
  for (let p = 0; p < 20; p++) {
    const r = lignesDe(await lire(p ? `${INDEX}?page=${p}` : INDEX));
    if (!r.lignes.length) throw new Error(`${INDEX}?page=${p} : aucune ligne lue — le tableau a changé de forme`);
    const neuve = r.lignes.find((l) => l.legislature > LEGISLATURE || (l.legislature === LEGISLATURE && l.session > SESSION));
    if (neuve) throw new Error(`nouvelle session ${neuve.legislature}(${neuve.session}) dans la liste : mettre LEGISLATURE et SESSION à jour (nt-commun.js) et archiver l’ancienne`);
    const nous = r.lignes.filter((l) => l.legislature === LEGISLATURE && l.session === SESSION);
    lignes.push(...nous);
    if (nous.length < r.lignes.length || r.derniere(p)) break;
  }
  // Le contrôle : la numérotation va de 1 à N, sans trou ni doublon.
  const nums = lignes.map((l) => l.num).sort((a, b) => a - b);
  const trous = Array.from({ length: nums.at(-1) }, (_, i) => i + 1).filter((n) => !nums.includes(n));
  if (new Set(nums).size !== nums.length) throw new Error('un numéro de projet paraît deux fois — on n’écrit rien');
  console.log(`${lignes.length} projets, n° ${nums[0]} à ${nums.at(-1)}${trous.length ? ` ⚠ absents de la liste officielle : ${trous.join(', ')}` : ', sans trou'}`);

  const cache = lireJson(FICHES) ?? { fiches: {} };
  let lues = 0;
  for (const l of lignes) {
    const c = cache.fiches[l.num];
    // Une étape du comité ne se voit que sur la fiche : un projet encore à l'étude est relu à chaque passage.
    if (c?.etapesListe === l.etapes && c.fiche === l.fiche && c.etapes?.Assent) continue;
    try { cache.fiches[l.num] = { etapesListe: l.etapes, fiche: l.fiche, ...lireFiche(await lire(l.fiche)), luLe: new Date().toISOString() }; lues++; }
    catch (e) { console.log(`  n° ${l.num} : ${e.message.slice(0, 140)}`); process.exitCode = 1; if (/429|demandé d'arrêter/.test(e.message)) break; }
    if (lues % 10 === 0) writeFileSync(FICHES, JSON.stringify(cache, null, 1) + '\n');
  }
  mkdirSync('data', { recursive: true });
  writeFileSync(FICHES, JSON.stringify(cache, null, 1) + '\n');
  const sansFiche = lignes.filter((l) => !cache.fiches[l.num]);
  if (sansFiche.length) throw new Error(`fiches jamais lues : n° ${sansFiche.map((l) => l.num).join(', ')} — bills.json n’est pas réécrit`);

  const { deputes = [], anciens = [] } = lireJson('data/deputes.json') ?? {};
  const parCle = new Map([...deputes, ...anciens].map((d) => [d.cle, d]));
  const parrains = Object.assign({}, ...Object.values(lireJson('data/hansard.json')?.seances ?? {}).map((s) => s.parrains ?? {}));
  const ancien = lireJson(SORTIE);
  const avant = new Map((ancien?.bills ?? []).map((b) => [b.num, b]));
  const titresFr = lireJson('data/titres-fr.json')?.titres ?? {};
  const resumes = lireJson('data/resumes.json')?.resumes ?? {};
  const puces = (n, l) => { const r = resumes[`${LEGISLATURE}-${SESSION}-${n}-${l}`]; return r?.puces?.length ? r.puces.map((p) => `- ${l === 'fr' ? apostropheFr(p) : p}`).join('\n') : null; };
  const inconnus = new Set();

  const bills = lignes.map((l) => {
    const f = cache.fiches[l.num], e = f.etapes, a = avant.get(l.num) ?? {};
    const dates = Object.fromEntries(Object.entries({
      premiere: e['First Reading'], deuxieme: e['Second Reading'], renvoi: e['Referral to Standing Committee'],
      amendePermanent: e['Standing Committee Amendments'], rapport: e['Reported to Committee of the Whole'],
      amendePlenier: e['Committee of the Whole Amendments'], sortiPlenier: e['Reported from Committee of the Whole'],
      troisieme: e['Third Reading'], sanction: e.Assent,
    }).filter(([, d]) => d));
    dates.comite = dates.sortiPlenier ?? dates.rapport ?? dates.renvoi; if (!dates.comite) delete dates.comite;
    const [status, note, noteEn, statusDeduit, step] = etat(dates);
    const imprime = parrains[l.num] ?? null;
    const parrain = imprime ? parCle.get(cleNom(imprime.replace(/\([^)]*\)/g, ''))) ?? [...deputes, ...anciens].find((d) => cleNom(d.name).split(' ').pop() === cleNom(imprime).split(' ').pop()) : null;
    if (imprime && !parrain) inconnus.add(imprime);
    const cle = `${LEGISLATURE}-${SESSION}-${l.num}`;
    const amende = Boolean(dates.amendePermanent || dates.amendePlenier);
    return {
      id: LEGISLATURE * 100000 + SESSION * 1000 + l.num, num: l.num, legislature: LEGISLATURE, introSession: SESSION,
      type: null, typeEn: null,       // la source n'écrit nulle part « du gouvernement » ou « de député·e »
      title: titresFr[cle] ?? null, titleEn: l.titre.replace(/,\s*$/, ''), titleCatalogue: l.titre,
      titleFrOfficiel: Boolean(titresFr[cle]), titleFrTraduit: false,
      status, statusDeduit, step, codeEtat: null, note, noteEn,
      presentedOn: dates.premiere ?? null, lastActivity: Object.values(dates).sort().pop() ?? null, dates, datesBrutes: e,
      loi: null, loiBrut: null, loiUrl: null, amende, amendeBrut: null, amendements: null, memoires: null, commencement: null, hansard: [],
      url: f.pdf ?? l.fiche, urlEn: f.pdf ?? l.fiche, urlFiche: l.fiche, urlTexte: f.pdf, sansTexte: !f.pdf,
      parti: null, sponsor: parrain?.officiel ?? null, sponsorImprime: imprime, sponsorTitre: null,
      sponsorSlug: parrain?.slug ?? null, sponsorCle: parrain?.cle ?? null, sponsorInitiales: null,
      titleLongEn: null, ficheLueLe: f.luLe, ficheErreur: null,
      noteExplicativeEn: a.noteExplicativeEn ?? null, texteSignes: a.texteSignes ?? null, texteTropLong: false, texteErreur: a.texteErreur ?? null, texteLuLe: a.texteLuLe ?? null,
      summary: puces(l.num, 'fr'), summaryEn: puces(l.num, 'en'),
      ...(puces(l.num, 'fr') ? { summaryAiGenerated: true, summarySource: 'texte officiel bilingue publié par l’Assemblée législative', summaryGeneratedAt: resumes[`${cle}-fr`].faitLe } : {}),
    };
  });
  if (ancien?.bills?.length > bills.length) throw new Error(`${bills.length} projets contre ${ancien.bills.length} hier — on n’écrase pas`);
  writeFileSync(SORTIE, JSON.stringify({
    source: HOTE + INDEX, legislature: LEGISLATURE, session: SESSION, sessionLibelle: '2023 - 2027', scrapedAt: new Date().toISOString(),
    avis: 'Projets de loi lus sur ntlegislativeassembly.ca. Le parrain vient du Hansard de la première lecture. Le titre français est celui de la couverture du texte officiel bilingue. L’état est déduit de la dernière étape datée quand statusDeduit vaut true.',
    count: bills.length, sansTexte: bills.filter((b) => b.sansTexte).length, sansFiche: 0, numerosAbsents: trous, textesLuLe: ancien?.textesLuLe ?? null, bills,
  }, null, 1) + '\n');
  console.log(`  ${lues} fiches lues · sanctionnés ${bills.filter((b) => b.status === 'sanctionne').length} · en cours ${bills.filter((b) => b.status === 'encours').length} · parrain joint ${bills.filter((b) => b.sponsor).length}/${bills.length} · titre français ${bills.filter((b) => b.title).length}`);
  const sans = bills.filter((b) => !b.sponsor).map((b) => b.num);
  if (sans.length) console.log(`  sans parrain : n° ${sans.join(', ')}${inconnus.size ? ` — noms sans jonction : ${[...inconnus].join(', ')}` : ''}`);
}
if (process.argv[2] === '--essai') { const h = readFileSync(process.argv[3], 'utf-8'); console.log(JSON.stringify(/views-field-field-bill-number/.test(h) ? lignesDe(h).lignes.slice(0, 2) : lireFiche(h), null, 1)); }
else main().catch((e) => { console.error('bills.js :', e.message); process.exitCode = 1; });
