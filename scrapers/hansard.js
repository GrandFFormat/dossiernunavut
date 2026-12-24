// Le Hansard du Nunavut, séance par séance (24 déc. 2026).
//
// LA SOURCE : /hansard, un PDF par séance. Pour la session en cours, ce sont les « Blues » : la
// transcription NON RÉVISÉE. L'adresse change quand une version corrigée paraît, la séance est alors relue.
//
// CE QU'ON EN TIRE, et rien d'autre :
//   1. LE PARRAIN : sous « Bill 14 - … - First Reading », la personne qui dit « I move … that Bill 14 ».
//      Le nom doit être celui de l'intertitre du même numéro, sinon rien (null).
//   2. LES MOTIONS : « Motion 7-7(2): Extended Adjournment (Taqtu) », puis l'issue annoncée.
//   3. UN GUET DES VOTES NOMINATIFS. À la lecture du 24 déc. 2026, les votes se prennent à main levée et
//      personne n'est nommé. Si « recorded vote » apparaît un jour dans la bouche de la présidence, le
//      robot échoue EXPRÈS : il faut alors écrire la lecture des noms, pas la deviner.
//
// data/hansard.json garde le relevé et reste dans le dépôt : une séance lue n'est pas relue.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { load } from 'cheerio';
import pdf from 'pdf-parse/lib/pdf-parse.js';
import { lire, document, texte, absolue, sansTitres, LEGISLATURE, SESSION, DEBUT_SESSION, HOTE } from './nu-commun.js';

const INDEX = '/hansard';
const SORTIE = 'data/hansard.json';
const MOTIONS = 'data/motions.json';
const GRAMMAIRE = 1;   // à augmenter quand la lecture change : tout est relu
const lireJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf-8')) : null);

export function seancesDe(html) {
  const $ = load(html);
  const s = new Map();
  $('a[href$=".pdf"]').each((_, a) => {
    const href = $(a).attr('href'), m = href.match(/\/(\d{4})(\d{2})(\d{2})_/);
    if (!m || /Leadership/i.test(href)) return;      // le Forum n'est pas une séance de l'Assemblée
    const date = `${m[1]}-${m[2]}-${m[3]}`;
    if (date < DEBUT_SESSION) return;
    const x = { date, url: absolue(href), langue: /Inuktitut/i.test(href) ? 'iu' : 'en', titre: texte($(a).html()) };
    if (!s.has(date) || s.get(date).langue === 'iu') s.set(date, x);
  });
  return [...s.values()].sort((a, b) => a.date.localeCompare(b.date));
}

const ligne = (t) => t.replace(/\s+/g, ' ').trim();
const PIED = /^\s*(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day, \w+ \d{1,2}, \d{4}\s+Nunavut Hansard.*$/gm;

export function relever(brut) {
  const t = brut.replace(PIED, '').replace(/\r/g, '');
  const corps = t.slice(Math.max(0, t.search(/>>\s*House commenced|Item 1\s*:/i)));   // après la table des matières
  const parrains = {};
  for (const m of corps.matchAll(/^\s*Bill (\d+)\b[^\n]*(?:\n[^\n:]*)?First\s*\n?\s*Reading\s*$/gim)) {
    const suite = corps.slice(m.index + m[0].length, m.index + m[0].length + 900);
    const p = suite.match(/(?:^|\n)\s*((?:Hon\.|Mr\.|Ms\.|Mrs\.|Premier)\s[^:\n(]{2,40}?)\s*(?:\([^)]*\))?:([\s\S]*?)(?=\n\s*(?:Speaker|Chair))/i);
    if (!p) continue;
    if (/I move/i.test(p[2]) && new RegExp(`that\\s+Bill\\s+${m[1]}\\b`, 'i').test(p[2])) parrains[m[1]] = sansTitres(ligne(p[1]));
  }
  const motions = [];
  const RE = new RegExp(`^\\s*Motion\\s+(\\d+)\\s*[-–]\\s*${LEGISLATURE}\\(${SESSION}\\)\\s*:\\s*([^\\n]*(?:\\n(?![^\\n]*:)[^\\n]+)?)`, 'gim');
  const tetes = [...corps.matchAll(RE)];
  for (const m of tetes) {
    const tete = ligne(m[2]);
    if (/Notices? of/i.test(tete) || !/\(([^)]+)\)$/.test(tete)) continue;
    const apres = tetes.find((x) => x.index > m.index)?.index ?? corps.length;
    const bloc = corps.slice(m.index + m[0].length, Math.min(apres, m.index + 20000));
    const issue = bloc.match(/motion\s+(?:is|has\s+been)\s+(?:now\s+)?(carried|defeated|withdrawn)/i)?.[1]?.toLowerCase() ?? null;
    const fin = bloc.search(/Thank\s+you,\s+Mr\.\s+Speaker\.\s*\n\s*\n?\s*Speaker/i);
    motions.push({ num: +m[1], titreEn: tete.replace(/\s*\([^)]+\)$/, ''), auteur: tete.match(/\(([^)]+)\)$/)[1], issue, longueur: fin });
  }
  const nominal = /\brecorded vote\b|\b(?:in favour|opposed|abstentions?)\s*[:,]\s*\d+\b/i.exec(corps);
  return { parrains, motions, voteNominatif: nominal ? ligne(corps.slice(Math.max(0, nominal.index - 200), nominal.index + 200)) : null };
}

async function main() {
  const seances = seancesDe(await lire(INDEX));
  if (!seances.length) throw new Error('aucune séance lue — la page a changé de forme');
  const garde = lireJson(SORTIE) ?? { seances: {} };
  let lues = 0;
  for (const s of seances) {
    const a = garde.seances[s.date];
    if (a?.url === s.url && a.grammaire === GRAMMAIRE) continue;
    if (s.langue === 'iu') { garde.seances[s.date] = { url: s.url, grammaire: GRAMMAIRE, langue: 'iu', parrains: {}, motions: [], voteNominatif: null }; continue; }
    const r = relever((await pdf(await document(s.url))).text);
    garde.seances[s.date] = { url: s.url, grammaire: GRAMMAIRE, langue: 'en', ...r }; lues++;
    writeFileSync(SORTIE, JSON.stringify(garde, null, 1) + '\n');
  }
  garde.source = HOTE + INDEX; garde.scrapedAt = new Date().toISOString();
  writeFileSync(SORTIE, JSON.stringify(garde, null, 1) + '\n');

  // Une motion peut paraître à deux séances (avis, puis débat) : la dernière issue connue l'emporte.
  const motions = new Map();
  for (const [date, s] of Object.entries(garde.seances).sort()) for (const m of s.motions ?? []) {
    const avant = motions.get(m.num);
    if (avant?.statut && !m.issue) continue;
    motions.set(m.num, {
      num: `${m.num}-${LEGISLATURE}(${SESSION})`, type: 'assemblee', titreEn: m.titreEn, auteurEn: m.auteur,
      statut: { carried: 'adoptee', defeated: 'rejetee', withdrawn: 'retiree' }[m.issue] ?? null, dateStatut: date, sourceEn: s.url,
    });
  }
  writeFileSync(MOTIONS, JSON.stringify({ source: HOTE + INDEX, motions: [...motions.values()] }, null, 1) + '\n');
  const parrains = Object.assign({}, ...Object.values(garde.seances).map((s) => s.parrains));
  console.log(`${seances.length} séances depuis le ${DEBUT_SESSION}, ${lues} lues · parrains ${Object.keys(parrains).length} · motions ${motions.size} (${[...motions.values()].filter((m) => m.statut).length} avec issue)`);
  const iu = Object.entries(garde.seances).filter(([, s]) => s.langue === 'iu').map(([d]) => d);
  if (iu.length) console.log(`  en inuktitut seulement, non lues : ${iu.join(', ')}`);
  const nominatifs = Object.entries(garde.seances).filter(([, s]) => s.voteNominatif && !s.nominatifVu);
  for (const [d, s] of nominatifs) console.error(`  ⚠ vote nominatif possible le ${d} : ${s.voteNominatif}`);
  if (nominatifs.length) process.exitCode = 1;
}
if (process.argv[2] === '--essai') for (const p of process.argv.slice(3)) console.log(p, JSON.stringify(relever((await pdf(readFileSync(p))).text), null, 1));
else main().catch((e) => { console.error('hansard.js :', e.message); process.exitCode = 1; });
