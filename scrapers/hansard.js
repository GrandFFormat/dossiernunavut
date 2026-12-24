// Le Hansard des Territoires du Nord-Ouest, séance par séance (23 déc. 2026).
//
// LA SOURCE : le fichier Word de chaque séance (/documents-proceedings/hansard). Le PDF est en deux
// colonnes entrelacées et la page web est coupée en dix : le Word se lit d'un trait, en une lecture.
//
// CE QU'ON EN TIRE, et rien d'autre :
//   1. LES VOTES PAR APPEL NOMINAL. Titre « Recorded Vote », puis la personne au greffe nomme les
//      membres debout PAR CIRCONSCRIPTION (« The Member for Range Lake. »), en groupes : pour, contre,
//      abstentions. La présidence annonce ensuite les totaux. Un vote n'est gardé que si les groupes
//      lus donnent EXACTEMENT les totaux annoncés ; sinon il est listé comme non publié, avec la raison.
//   2. LE PARRAIN. La fiche d'un projet ne le nomme pas. Le Hansard, oui : « HON. X: I wish to present
//      to the House Bill 67 … to be read for the first time ».
//   3. LES PRÉSENCES (« Members Present »), qui servent à vérifier les votes.
//
// data/hansard.json garde le relevé de chaque séance et reste dans le dépôt : une séance lue n'est relue
// que si son fichier change d'adresse (la version révisée en a une nouvelle).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { load } from 'cheerio';
import { lire, document, texte, absolue, LEGISLATURE, SESSION, HOTE } from './nt-commun.js';

const SORTIE = 'data/hansard.json';
const GRAMMAIRE = 1;   // à augmenter quand la lecture change : tout est relu (depuis data/cache/ s'il est là)

/** Un fichier dans un zip (le .docx), sans dépendance. */
export function duZip(buf, nom) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('pas un fichier Word');
  let p = buf.readUInt32LE(e + 16);
  for (let n = buf.readUInt16LE(e + 10); n > 0; n--) {
    const [methode, taille, ln, lx, lc, debut] = [buf.readUInt16LE(p + 10), buf.readUInt32LE(p + 20), buf.readUInt16LE(p + 28), buf.readUInt16LE(p + 30), buf.readUInt16LE(p + 32), buf.readUInt32LE(p + 42)];
    if (buf.toString('utf8', p + 46, p + 46 + ln) === nom) {
      const d = debut + 30 + buf.readUInt16LE(debut + 26) + buf.readUInt16LE(debut + 28);
      const brut = buf.subarray(d, d + taille);
      return (methode === 0 ? brut : inflateRawSync(brut)).toString('utf8');
    }
    p += 46 + ln + lx + lc;
  }
  throw new Error(`${nom} absent du fichier Word`);
}

/** Les paragraphes d'un Word : { style, t }, sans la table des matières. */
export function paragraphes(buf) {
  const xml = duZip(buf, 'word/document.xml');
  return [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((m) => ({
    style: m[0].match(/<w:pStyle w:val="([^"]+)"/)?.[1] ?? '',
    t: texte(m[0].replace(/<w:instrText[\s\S]*?<\/w:instrText>/g, '').replace(/<w:(?:tab|br)\/>/g, ' ')
      .replace(/<w:noBreakHyphen\/>/g, '-').replace(/<w:softHyphen\/>/g, '').replace(/<\/?w:[^>]+>/g, '')),
  })).filter((p) => p.t && !/^TOC/i.test(p.style));
}

const MOTS = { zero: 0, none: 0, nil: 0, no: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const NB = `(\\d+|${Object.keys(MOTS).join('|')})`;
const nombre = (s) => (s == null ? null : /^\d+$/.test(s) ? +s : MOTS[s.toLowerCase()]);
function totaux(t) {
  const pour = t.match(new RegExp(`\\b${NB}\\s+(?:members?\\s+)?(?:are\\s+|were\\s+)?(?:in\\s+favou?r|for\\b)`, 'i')) ?? t.match(new RegExp(`\\bin favou?r,?\\s+${NB}\\b`, 'i'));
  const contre = t.match(new RegExp(`\\b${NB}\\s+(?:members?\\s+)?(?:are\\s+|were\\s+)?(?:opposed|opposing|against)`, 'i')) ?? t.match(new RegExp(`\\b(?:opposed|against),?\\s+${NB}\\b`, 'i'));
  const abst = t.match(new RegExp(`\\b${NB}\\s+(?:members?\\s+)?(?:are\\s+|were\\s+)?(?:abstentions?|abstained|abstaining|abstain)`, 'i')) ?? t.match(new RegExp(`\\babst\\w+,?\\s+${NB}\\b`, 'i'));
  return pour ? { pour: nombre(pour[1]), contre: nombre(contre?.[1]), abstentions: nombre(abst?.[1]) } : null;
}
const CIRCO = /\bMembers?\s+(?:for|from|of)\s+(?:the\s+)?([A-Z][^.,;:]*?)(?=\s*(?:[.,;:]|$|\bThe Member))/g;
const circosDe = (t) => [...t.matchAll(CIRCO)].map((m) => m[1].trim());
const GREFFE = /^(?:(?:DEPUTY|ACTING|LAW|COMMITTEE|PRINCIPAL)\s+)*CLERK\b[^:]*:/i;

/** Les façons de ranger les groupes lus qui donnent les totaux annoncés. Une seule = sûr. */
function ranger(groupes, tot) {
  const essais = [];
  const aller = (i, r) => {
    if (i === groupes.length) {
      const ok = tot
        ? r.pour.length === tot.pour && (tot.contre == null ? !r.contre.length : r.contre.length === tot.contre) && (tot.abstentions == null ? !r.abstentions.length : r.abstentions.length === tot.abstentions)
        : true;
      if (ok) essais.push(r);
      return;
    }
    for (const camp of groupes[i].camps) aller(i + 1, { ...r, [camp]: [...r[camp], ...groupes[i].noms] });
  };
  aller(0, { pour: [], contre: [], abstentions: [] });
  return essais;
}

export function lireSeance(ps) {
  const debut = Math.max(0, ps.findIndex((p) => /^Members Present/i.test(p.t)));
  const presents = ps[debut + 1]?.t ?? null;
  const votes = [], rates = [], parrains = {};
  let h1 = null, h2 = null, ouvert = null;
  const fermer = () => {
    if (!ouvert) return;
    const o = ouvert; ouvert = null;
    if (!o.groupes.length) { rates.push(`${o.sujet ?? o.section ?? '?'} : aucun nom lu`); return; }
    const essais = ranger(o.groupes, o.tot);
    const distincts = [...new Map(essais.map((r) => [JSON.stringify(r), r])).values()];
    if (distincts.length !== 1) {
      rates.push(`${o.sujet ?? o.section ?? '?'} : ${o.groupes.map((g) => g.noms.length).join(' + ')} noms lus, annoncé ${o.tot ? `${o.tot.pour}/${o.tot.contre}/${o.tot.abstentions}` : 'rien'}`);
      return;
    }
    votes.push({ section: o.section, sujet: o.sujet, annonce: o.tot, issue: o.issue, ...distincts[0] });
  };
  for (let i = debut; i < ps.length; i++) {
    const { style, t } = ps[i];
    if (/^Recorded Vote\b/i.test(t) && t.length < 30) {
      // Un deuxième titre au milieu du même vote (6 nov. 2026, projet 66) : on continue.
      if (!ouvert) ouvert = { section: h1, sujet: h2, groupes: [], camps: ['pour'], tot: null, issue: null, depuis: i };
      continue;
    }
    if (/^Heading1$/i.test(style)) { fermer(); h1 = t; h2 = null; continue; }
    if (/^Heading2$/i.test(style)) { fermer(); h2 = t; continue; }
    if (ouvert) {
      const noms = circosDe(t);
      if (GREFFE.test(t) || (noms.length > 2 && !/^(?:MR|MADAM|MS)\.?\s+(?:DEPUTY\s+)?SPEAKER/i.test(t))) {
        if (noms.length) { ouvert.groupes.push({ noms, camps: ouvert.camps }); ouvert.camps = []; }
      } else {
        const camps = new Set(ouvert.camps);
        if (/oppos|against/i.test(t)) camps.add('contre');
        if (/abst/i.test(t)) camps.add('abstentions');
        if (/those in favou?r/i.test(t) && !ouvert.groupes.length) camps.add('pour');
        ouvert.camps = [...camps];
      }
      const tot = totaux(t);
      if (tot && ouvert.groupes.length) ouvert.tot = tot;
      if (/\b(?:carried|passed)\b/i.test(t)) ouvert.issue ??= 'adopte';
      if (/\bdefeated\b|\bnot carried\b/i.test(t)) ouvert.issue = 'rejete';
      if ((ouvert.tot && (ouvert.issue || i - ouvert.depuis > 6)) || i - ouvert.depuis > 14) {
        // l'issue suit parfois au paragraphe d'après : « ---Carried »
        if (!ouvert.issue && /^-*\s*(Carried|Defeated)/i.test(ps[i + 1]?.t ?? '')) ouvert.issue = /Carried/i.test(ps[i + 1].t) ? 'adopte' : 'rejete';
        fermer();
      }
    }
    const m = t.match(/^([A-Z][A-Za-z.'\- ]{3,60}?):[\s\S]*?\bBill\s+(\d+)\b[\s\S]{0,260}?\b(?:for|a)\s+(?:the\s+)?first time/i);
    if (m) parrains[m[2]] = m[1].trim();
  }
  fermer();
  return { presents, votes, rates, parrains };
}

/** Les séances de la session : { jour, date, page, word }. */
async function seances() {
  const vues = new Map();
  for (let page = 0; page < 12; page++) {
    const $ = load(await lire(`/documents-proceedings/hansard${page ? `?page=${page}` : ''}`));
    let autres = false;
    $('table').each((_, tab) => {
      const cap = texte($(tab).find('caption').html());
      const m = cap.match(/(\d+)\w*\s+Assembly,\s*(\d+)\w*\s+Session/i);
      if (!m) throw new Error(`légende de tableau inconnue : « ${cap} »`);
      if (+m[1] !== LEGISLATURE || +m[2] !== SESSION) { autres = true; return; }
      $(tab).find('tbody tr').each((_i, tr) => {
        const a = $(tr).find('a[href^="/hansard/"]').first().attr('href');
        const word = $(tr).find('a[href$=".docx"], a[href$=".DOCX"]').attr('href') ?? null;
        const date = $(tr).find('time').attr('datetime')?.slice(0, 10) ?? null;
        if (a && date) vues.set(a, { jour: +texte($(tr).find('td').first().html()) || null, date, page: HOTE + a, word: word ? absolue(word) : null });
      });
    });
    if (autres || !$('.pager a[href*="page=' + (page + 1) + '"]').length) break;
  }
  return [...vues.values()].sort((a, b) => a.date.localeCompare(b.date) || a.page.localeCompare(b.page));
}

async function main() {
  const avant = existsSync(SORTIE) ? JSON.parse(readFileSync(SORTIE, 'utf-8')) : { seances: {} };
  const liste = await seances();
  if (liste.length < Object.keys(avant.seances).length) throw new Error(`${liste.length} séances contre ${Object.keys(avant.seances).length} hier — on n’écrase pas`);
  const sorties = { ...avant.seances };
  const ecrire = () => { mkdirSync('data', { recursive: true }); writeFileSync(SORTIE, JSON.stringify({ source: `${HOTE}/documents-proceedings/hansard`, scrapedAt: new Date().toISOString(), annoncees: liste.length, seances: sorties }, null, 1) + '\n'); };
  let lues = 0, rates = 0;
  for (const s of liste) {
    const cle = s.page.split('/').pop();
    const c = sorties[cle];
    if (c && c.word === s.word && c.grammaire === GRAMMAIRE && !c.erreur) continue;
    if (!s.word) { sorties[cle] = { ...s, erreur: 'pas de fichier Word' }; rates++; continue; }
    try {
      sorties[cle] = { ...s, grammaire: GRAMMAIRE, ...lireSeance(paragraphes(await document(s.word))) };
      lues++;
    } catch (e) {
      rates++;
      if (!c) sorties[cle] = { ...s, erreur: e.message.slice(0, 200) };
      console.log(`  ${cle} : ${e.message.slice(0, 140)}`);
      if (/HTTP 429|demandé d'arrêter/.test(e.message)) break;   // le reste au prochain passage
    }
    if (lues % 10 === 0) ecrire();
  }
  ecrire();
  const t = Object.values(sorties);
  console.log(`${liste.length} séances annoncées, ${t.filter((x) => x.votes).length} lues (${lues} ce passage, ${rates} en échec)`);
  console.log(`  ${t.reduce((n, x) => n + (x.votes?.length ?? 0), 0)} votes par appel nominal sûrs, ${t.reduce((n, x) => n + (x.rates?.length ?? 0), 0)} écartés`);
  for (const x of t) for (const r of x.rates ?? []) console.log(`    ⚠ ${x.date} — ${r}`);
  if (t.filter((x) => x.votes).length < liste.length) process.exitCode = 1;
}
if (process.argv[2] === '--essai') console.log(JSON.stringify(lireSeance(paragraphes(readFileSync(process.argv[3]))), null, 1));
else main().catch((e) => { console.error('hansard.js :', e.message); process.exitCode = 1; });
