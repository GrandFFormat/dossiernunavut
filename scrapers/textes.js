// Le texte officiel de chaque projet de loi : un PDF bilingue, l'anglais à gauche, le français à droite.
//
// Ce qu'on en garde dans le dépôt : le TITRE FRANÇAIS OFFICIEL (couverture du PDF, data/titres-fr.json)
// et la longueur. Le texte entier reste en local (data/textes/, hors de git) : il sert aux résumés, et
// aucune condition de réutilisation n'est publiée par l'Assemblée.
//
// La couverture imprime les titres en capitales. La casse est remise par casse() ; la forme des mots
// n'est jamais changée. Une couverture sans titre français lisible laisse le titre à null.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { document, apostropheFr } from './nt-commun.js';
const pdfParse = createRequire(import.meta.url)('pdf-parse/lib/pdf-parse.js');
const CACHE = 'data/textes', TITRES = 'data/titres-fr.json', BILLS = 'data/bills.json';

/** Les deux colonnes du PDF, page par page : { en, fr }. */
export async function colonnes(octets) {
  const pages = [];
  await pdfParse(octets, { pagerender: async (p) => {
    const milieu = p.view[2] * 0.475;
    const lignes = { en: new Map(), fr: new Map() };
    for (const i of (await p.getTextContent()).items) {
      if (!i.str.trim()) continue;
      const [x, y] = [i.transform[4], Math.round(i.transform[5])];
      const col = lignes[x < milieu ? 'en' : 'fr'];
      const cle = [...col.keys()].find((k) => Math.abs(k - y) <= 3) ?? y;
      if (!col.has(cle)) col.set(cle, []);
      col.get(cle).push([x, i.str, i.width]);
    }
    const rendre = (m) => [...m].sort((a, b) => b[0] - a[0]).map(([, ms]) => {
      let s = '', fin = null;
      for (const [x, str, w] of ms.sort((a, b) => a[0] - b[0])) { s += (fin != null && x - fin > 1.5 && !s.endsWith(' ') ? ' ' : '') + str; fin = x + w; }
      return s.replace(/\s+/g, ' ').trim();
    });
    pages.push({ en: rendre(lignes.en), fr: rendre(lignes.fr) });
    return '';
  } });
  return pages;
}

const NOMS_PROPRES = ['Territoires du Nord-Ouest', 'Assemblée législative', 'Conseil exécutif', 'Charte', 'Canada', 'Yellowknife', 'Mackenzie', 'Nations Unies', 'Tlicho', 'Dénés', 'Inuvialuit', 'Gwich’in', 'Sahtu'];
/** « LOI MODIFIANT LA LOI SUR LES NORMES D'EMPLOI » → « Loi modifiant la Loi sur les normes d’emploi ». */
export function casse(t) {
  let s = apostropheFr(t.replace(/\s+/g, ' ').trim().toLocaleLowerCase('fr'));
  s = s.charAt(0).toLocaleUpperCase('fr') + s.slice(1);
  s = s.replace(/\b(la|à la|de la|cette) loi(?= (?:sur|de|d’|concernant|modifiant|électorale|no|n))/g, '$1 Loi');
  for (const n of NOMS_PROPRES) s = s.replace(new RegExp(n.replace(/[’']/g, '[’\']'), 'gi'), n);
  return s.replace(/\bn[o°º]\s*(\d)/gi, 'n° $1');
}
export function titreFr(pages) {
  const l = pages[0]?.fr ?? [];
  const i = l.findIndex((x) => /PROJET\s+DE\s+LOI/i.test(x));
  if (i < 0) return null;
  const t = [];
  for (const x of l.slice(i + 1)) { if (/^DISPOSITION|lecture|Reading|Chairperson|Reported|Committee|Assent|^Au Comit|^Pr[ée]sident|\bDate\b/i.test(x)) break; t.push(x); }
  const brut = t.join(' ').replace(/-\s+(?=[A-ZÉÈ])/g, '-').trim();
  return /^LOI\b/i.test(brut) && brut.length < 300 ? brut : null;
}

async function main() {
  const data = JSON.parse(readFileSync(BILLS, 'utf-8'));
  mkdirSync(CACHE, { recursive: true });
  const titres = existsSync(TITRES) ? JSON.parse(readFileSync(TITRES, 'utf-8')) : { titres: {}, bruts: {}, adresses: {} };
  let lus = 0; const sans = [];
  for (const b of data.bills) {
    const cle = `${b.legislature}-${b.introSession}-${b.num}`;
    const enCache = existsSync(`${CACHE}/${b.id}.en.txt`);
    // Le robot repart d'un disque vide : il ne relit que les textes dont l'adresse a changé (réimpression).
    if (!b.urlTexte || (titres.adresses[cle] === b.urlTexte && (enCache || !process.argv.includes('--tout')))) { if (!titres.titres[cle]) sans.push(b.num); else b.title = titres.titres[cle]; continue; }
    try {
      const pages = await colonnes(await document(b.urlTexte));
      const [en, fr] = ['en', 'fr'].map((k) => pages.map((p) => p[k].join('\n')).join('\n\n'));
      writeFileSync(`${CACHE}/${b.id}.en.txt`, en); writeFileSync(`${CACHE}/${b.id}.fr.txt`, fr);
      const brut = titreFr(pages);
      if (brut) { titres.bruts[cle] = brut; titres.titres[cle] = casse(brut); } else sans.push(b.num);
      titres.adresses[cle] = b.urlTexte;
      Object.assign(b, { texteSignes: en.length, texteErreur: null, texteLuLe: new Date().toISOString().slice(0, 10), title: titres.titres[cle] ?? null, titleFrOfficiel: Boolean(titres.titres[cle]) });
      lus++;
    } catch (e) {
      b.texteErreur = e.message.slice(0, 160); process.exitCode = 1;
      console.log(`  n° ${b.num} : ${e.message.slice(0, 120)}`);
      if (/429|demandé d'arrêter/.test(e.message)) break;
    }
  }
  titres.avis = 'Titres français officiels, lus sur la couverture du texte bilingue de chaque projet. « bruts » : tels qu’imprimés, en capitales. « titres » : la casse remise.';
  writeFileSync(TITRES, JSON.stringify(titres, null, 1) + '\n');
  data.textesLuLe = new Date().toISOString();
  writeFileSync(BILLS, JSON.stringify(data, null, 1) + '\n');
  console.log(`${lus} textes lus, ${Object.keys(titres.titres).length} titres français officiels${sans.length ? ` · sans titre français : n° ${sans.join(', ')}` : ''}`);
}
if (process.argv[2] === '--essai') { const p = await colonnes(readFileSync(process.argv[3])); console.log(titreFr(p), '→', casse(titreFr(p) ?? '')); console.log(p.slice(12, 14).map((x) => x.en.join('\n') + '\n=====\n' + x.fr.join('\n')).join('\n#####\n').slice(0, 3500)); }
else main().catch((e) => { console.error('textes.js :', e.message); process.exitCode = 1; });
