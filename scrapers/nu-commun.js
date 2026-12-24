// Ce que les scrapers du Nunavut partagent (cadre repris du Nouveau-Brunswick par les T.N.-O., 24 déc. 2026).
//
// Règle n° 1 : jamais de donnée inventée, jamais de protection contournée. Le robot se présente
// pour ce qu'il est (USER_AGENT). Un 403, un 404 ou un défi anti-robot est une réponse : lire()
// lève une erreur, le scraper s'arrête sans écrire et les données de la veille restent.
//
// www.assembly.nu.ca : robots.txt lu le 24 déc. 2026. Aucun Crawl-delay ; il n'interdit que les dossiers
// techniques de Drupal (/core/, /admin/, /search/, /user/…). On s'impose 10 secondes entre deux lectures :
// le site voisin des T.N.-O., même logiciel, a répondu 429 à 2-3 secondes.
// Un 429 arrête TOUT le passage (coupe-circuit) : on ne relance pas un serveur qui demande d'arrêter.
//
// USAGE : l'Assemblée permet la reproduction. Texte lu le 24 déc. 2026 sous la liste des projets de loi :
// « The material on this site may be reproduced, in whole or in part and by any means, without further
// permission from the Office of the Legislative Assembly. » Deux conditions : ne pas laisser croire que
// l'Assemblée répond de l'exactitude de la copie, ni qu'elle appuie le site ou lui est affiliée. La page
// des règles et le pied de page le disent.
//
// ⚠ nunavutlegislation.ca (ministère de la Justice, lois codifiées) INTERDIT les robots d'IA par son
// robots.txt (ClaudeBot, Claude-User, GPTBot…). On y mène par un lien, on ne le lit jamais.
//
// Deux garde-fous, parce qu'une erreur de programmation ne doit pas pouvoir lire le mauvais site
// ni violer un robots.txt en silence :
//   1. HOTES_PERMIS — tout autre domaine est refusé dans le code.
//   2. Le robots.txt de chaque domaine est lu avant sa première page, et toute adresse qu'il
//      interdit est refusée. Une seule reprise, et seulement pour une panne passagère.

import { load } from 'cheerio';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export const USER_AGENT =
  'dossiernunavut-scraper/0.1 (projet citoyen independant; +https://dossiernunavut.ca)';
export const HOTE = 'https://www.assembly.nu.ca';
export const LEGISLATURE = 7;    // la 7e Assemblée ; bills.js vérifie ce que la couverture des textes annonce
export const SESSION = 2;
export const DEBUT_SESSION = '2026-05-21';   // première séance de la 2e session (Hansard)
const DELAI_MS = 10_000;

// Les seuls domaines que les scrapers de ce site ont le droit de lire.
const HOTES_PERMIS = {
  'www.assembly.nu.ca': true,
};

function hotePermis(url) {
  const permis = HOTES_PERMIS[url.hostname];
  if (!permis) return false;
  if (permis === true) return true;
  return permis.some((prefixe) => url.pathname.startsWith(prefixe));
}

const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
let derniere = 0;
let file = Promise.resolve();
let coupe = null;                // rempli par un 429 : plus aucune lecture dans ce passage

// LA PAUSE GARDÉE SUR LE DISQUE. Les scrapers sont des programmes séparés : sans elle, chacun
// redemandait une page au serveur qui venait de dire non (23 déc. 2026). Un 429 ferme donc tout
// pour la durée demandée par le serveur (Retry-After), 12 h au moins.
const PAUSE = 'data/cache/pause.json';
const PAUSE_MIN_MS = 12 * 3600 * 1000;
function pauseEnCours() {
  try { const { jusqua, raison } = JSON.parse(readFileSync(PAUSE, 'utf8')); return Date.parse(jusqua) > Date.now() ? `${raison}, pause jusqu'au ${jusqua}` : null; } catch { return null; }
}
function couper(res) {
  const brut = res.headers.get('retry-after');
  const demande = brut ? (Number(brut) * 1000 || Date.parse(brut) - Date.now() || 0) : 0;
  const jusqua = new Date(Date.now() + Math.max(PAUSE_MIN_MS, demande)).toISOString();
  const raison = `le serveur a demandé d'arrêter (HTTP 429, Retry-After : ${brut ?? 'non précisé'})`;
  mkdirSync('data/cache', { recursive: true });
  writeFileSync(PAUSE, JSON.stringify({ jusqua, raison, le: new Date().toISOString() }, null, 1) + '\n');
  coupe = `${raison}, pause jusqu'au ${jusqua}`;
  return coupe;
}

// --- Le garde-fou robots.txt ----------------------------------------------------------------
const robots = new Map();   // origine → { interdits: [préfixes], delai }
async function reglesDe(origine) {
  if (robots.has(origine)) return robots.get(origine);
  const res = await fetch(`${origine}/robots.txt`, { headers: { 'User-Agent': USER_AGENT } });
  if (res.status === 429) throw new Error(`${origine}/robots.txt : ${couper(res)}`);
  // Un robots.txt absent (404) ne défend rien ; un robots.txt refusé ou en panne ne permet rien.
  if (!res.ok && res.status !== 404) throw new Error(`${origine}/robots.txt : HTTP ${res.status}, on ne lit rien sans lui`);
  derniere = Date.now();
  const regles = { interdits: [], delai: DELAI_MS };
  if (res.ok) {
    let pourNous = false;
    for (const brut of (await res.text()).split(/\r?\n/)) {
      const ligne = brut.replace(/#.*/, '').trim();
      const [cle, ...reste] = ligne.split(':');
      const val = reste.join(':').trim();
      if (/^user-agent$/i.test(cle)) pourNous = val === '*' || /dossier/i.test(val);
      else if (pourNous && /^disallow$/i.test(cle) && val) regles.interdits.push(val);
      else if (pourNous && /^crawl-delay$/i.test(cle) && Number(val)) regles.delai = Math.max(DELAI_MS, Number(val) * 1000);
    }
  }
  robots.set(origine, regles);
  return regles;
}

function interdit(regles, chemin) {
  return regles.interdits.some((motif) => {
    const re = new RegExp('^' + motif.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    return re.test(chemin);
  });
}

/**
 * Lit une adresse de assembly.nu.ca, en file, au rythme du robots.txt.
 * @param {string} chemin  chemin absolu sur assembly.nu.ca, ou adresse complète
 * @param {{ binaire?: boolean }} options
 */
export function lire(chemin, options = {}) {
  const url = new URL(chemin.startsWith('http') ? chemin : HOTE + chemin);
  const tache = file.then(async () => {
    if (!hotePermis(url)) {
      throw new Error(`${url} : hors des domaines permis à DossierNunavut — on ne le lit pas`);
    }
    coupe ??= pauseEnCours();
    if (coupe) throw new Error(`${url} : non lu, ${coupe}`);
    const regles = await reglesDe(url.origin);
    if (interdit(regles, url.pathname + url.search)) {
      throw new Error(`${url} : interdit par le robots.txt de ${url.host} — on ne le lit pas`);
    }
    let res, octets;
    for (let essai = 1; ; essai++) {
      const attente = regles.delai - (Date.now() - derniere);
      if (attente > 0) await dormir(attente);
      derniere = Date.now();
      try {
        res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'follow' });
        octets = Buffer.from(await res.arrayBuffer());
      } catch (e) {
        if (essai > 1) throw new Error(`${url} : ${e.message}`);
        continue;                                  // panne réseau passagère : une seule reprise
      }
      if (res.status === 429) {
throw new Error(`${url} : ${couper(res)}`);
      }
      // Un 5xx est la panne du serveur, pas un refus : une seule reprise, puis on s'arrête.
      if (res.status >= 500 && essai === 1) continue;
      break;
    }
    const debut = octets.subarray(0, 4000).toString('latin1');
    const defi = Boolean(res.headers.get('cf-mitigated')) || /Just a moment\.\.\.|cf-chl|challenge-platform|Attention Required/i.test(debut);
    if (!res.ok || defi) {
      throw new Error(`${url} : HTTP ${res.status}${defi ? ' (défi anti-robot — on ne le contourne pas)' : ''}`);
    }
    if (options.binaire) return octets;
    const latin = /charset=(iso-8859-1|windows-1252)/i.test(res.headers.get('content-type') || '')
      || /charset=["']?(iso-8859-1|windows-1252)/i.test(debut);
    return octets.toString(latin ? 'latin1' : 'utf8');
  });
  file = tache.catch(() => {});
  return tache;
}

export const lirePage = async (chemin) => load(await lire(chemin));

/** Texte lisible d'un bout de HTML : une seule espace, entités résolues. */
export function texte(html) {
  return String(html ?? '')
    .replace(/<sup>([\s\S]*?)<\/sup>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d))
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

export const normaliserChemin = (href) => String(href ?? '').split('\\').join('/');
export const absolue = (href, base = HOTE) => {
  const h = normaliserChemin(href);
  return !h ? null : h.startsWith('http') ? h : new URL(h, base + '/').href;
};

const MOIS_EN = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** Les dates de l'Assemblée s'écrivent « November 05, 2026 ». Tout ce qui n'est pas une date vaut null. */
export function dateNU(s) {
  const m = String(s ?? '').match(/\b([A-Z][a-z]{2})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})\b/);
  const mois = m && MOIS_EN[m[1].toLowerCase()];
  if (!mois || +m[2] < 1 || +m[2] > 31) return null;
  return `${m[3]}-${String(mois).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

/** Même logique que norm() côté page : sans accents, casse, tirets ni apostrophes. */
export function plierNom(nom) {
  return (nom || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[-–—'’.\\]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Les titres de courtoisie du Hansard (« Hon. John Main », « Ms. Brewster »). */
const TITRES = /^(The|Hon\.?|Honourable|The Honourable|K\.C\.|Q\.C\.|C\.M\.|O\.C\.|M\.D\.|Ph\.D\.|LL\.D\.|Dr\.?|Mr\.?|Mrs\.?|Ms\.?|Premier)$/i;

/** Retire les titres de courtoisie d'un nom déjà dans l'ordre courant : « Hon. Brian Comer » → « Brian Comer ». */
export function sansTitres(nom) {
  return String(nom ?? '').replace(/\s+/g, ' ').trim().split(' ').filter((m) => !TITRES.test(m.replace(/,$/, ''))).join(' ').trim();
}

/** La clé de jonction : premier mot + dernier mot, sans titres. « Janet Pitsiulaaq Brewster » → « janet brewster ». */
export function cleNom(nom) {
  const colle = String(nom ?? '').replace(/\b([A-Z])\.\s*(?=[A-Z]\.)/g, '$1').replace(/\b([A-Z]{2})\./g, '$1');
  const mots = plierNom(sansTitres(colle)).split(' ').filter((m) => m.length > 1);
  return mots.length < 2 ? plierNom(sansTitres(colle)) : `${mots[0]} ${mots[mots.length - 1]}`;
}

/** Une circonscription, pour la comparaison : « Iqaluit-Niaqunnguu » et « Iqaluit - Niaqunnguu » se rejoignent. */
export const cleCirco = (s) => plierNom(s).replace(/[^a-z]/g, '');

/** Un document (PDF, Word) lu une fois et gardé en local (data/cache/, hors du dépôt). */
export async function document(chemin) {
  const fichier = `data/cache/${createHash('sha1').update(chemin).digest('hex')}`;
  if (existsSync(fichier)) return readFileSync(fichier);
  const octets = await lire(chemin, { binaire: true });
  mkdirSync('data/cache', { recursive: true });
  writeFileSync(fichier, octets);
  return octets;
}

/** Le gouvernement est de consensus : aucun parti ne siège. Le code « — » ne s'affiche nulle part. */
export const SANS_PARTI = null;

/**
 * L’apostrophe française. Les modèles de langage écrivent la droite, « l'alcool », alors que tout le
 * reste du site porte la courbe, « l’alcool ». On la corrige dans le code, à l’écriture, et
 * uniquement en FRANÇAIS : les titres officiels anglais gardent la leur.
 */
export const apostropheFr = (s) => String(s ?? '').replace(/(\p{L})'(?=[\p{L}\p{N}«“"])/gu, '$1\u2019');
