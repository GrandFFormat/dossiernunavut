// Scraper — les résumés en langage clair des projets de loi des Territoires du Nord-Ouest, et leur titre français.
//
// CE QUE FAIT CE SCRIPT. Pour chaque projet de loi, il lit le TEXTE OFFICIEL (le PDF bilingue de la page
// du projet, séparé en deux colonnes par scrapers/textes.js) et demande à Claude trois à sept puces en
// langage courant, en anglais ET en français.
//
// LES DEUX LANGUES SONT OFFICIELLES. Le modèle reçoit le texte anglais au complet et le résumé en
// français en est rédigé, pas traduit. Le titre français n'est PAS demandé au modèle : c'est celui de la
// couverture (data/titres-fr.json, écrit par textes.js, que ce script ne touche jamais).
//
// UN SEUL APPEL PAR PROJET : envoyer le texte une fois au lieu de deux coupe le coût d'entrée de moitié.
//
// CE QUE LE RÉSUMÉ N'EST PAS : une donnée officielle. Il est marqué, daté, le modèle est nommé, et la
// fiche renvoie toujours au PDF de l'Assemblée. La consigne interdit d'ajouter quoi que ce soit
// d'absent du texte, de juger, et de meubler un projet purement procédural (« sansContenu »).
//
// LE SOMMAIRE. Les projets des T.N.‑O. portent souvent un « Summary » officiel avant le texte : la consigne
// dit au modèle de s'y fier d'abord.
//
// L'ARGENT. Rien n'est jamais repayé : la signature d'un résumé porte le modèle, la version de la
// consigne et l'empreinte du texte source. `--dry-run` chiffre le travail sans dépenser. Ce script ne lit
// jamais le site de l'Assemblée : le cache data/textes/ vient de scrapers/textes.js.
//
// CLÉ : ANTHROPIC_API_KEY, prise dans l'environnement ou dans api.env — jamais dans le dépôt,
// api.env est ignoré par git.
//
// Usage :
//   node scrapers/nt-resumes.js --dry-run       ce que ça coûterait, sans rien dépenser
//   node scrapers/nt-resumes.js --limit 4       un petit lot (4 projets) pour relire à la main
//   node scrapers/nt-resumes.js                 tout ce qui manque
//   node scrapers/nt-resumes.js --session 2     une seule session
//   node scrapers/nt-resumes.js --hors-ligne    seulement les textes déjà en cache
//   node scrapers/nt-resumes.js --nums 36,68    ces projets seulement
//   node scrapers/nt-resumes.js --groupe        un seul envoi, à moitié prix (pour un gros lot)

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { apostropheFr } from './nt-commun.js';

const ecrireJson = (chemin, donnees) => writeFileSync(chemin, `${JSON.stringify(donnees, null, 1)}\n`, 'utf8');

const SOURCE = 'data/bills.json';
const SORTIE = 'data/resumes.json';
const CACHE_TEXTES = 'data/textes';

const MODELE = 'claude-sonnet-5';
const VERSION_CONSIGNE = 1;        // à incrémenter quand la consigne change
const MAX_SIGNES = Infinity;   // aucun plafond (tranché par Martin sur les autres sites)
const MAX_PUCES = 7;
const MAX_JETONS_SORTIE = 2000;    // deux listes de puces et un titre : jamais coupé au milieu
const TARIF = { entree: 3, sortie: 15 };   // $ US par million de jetons, pour l'estimation seulement

/* ─── La consigne ─────────────────────────────────────────────────────────── */

const CONSIGNE = `You write plain-language summaries of bills of the Legislative Assembly of the Northwest Territories for an independent citizen website, for readers in a hurry or who struggle with long blocks of text. The site is bilingual: you return the SAME summary twice, once written in ENGLISH (puces_en) and once written in FRENCH (puces_fr). You receive the official English version of the bill; write the French bullets directly from that text, in natural Canadian French.

Format, for each language:
- Between 3 and ${MAX_PUCES} bullets. Never more than ${MAX_PUCES}, however complex the bill: keep the ones that matter most to the public and drop the rest.
- One concrete idea per bullet, ordinary words, about fifteen words maximum.
- No introduction, no conclusion, no heading — bullets only.
- The French and English bullets say the same things, in the same order.
- In French, use the official French name of the Northwest Territories acts and bodies when you are given it; otherwise translate it plainly when the translation is obvious.
- In French, the legislature is ALWAYS called « Assemblée législative » (the Legislative Assembly). Never « Chambre d'assemblée », never « Assemblée nationale » — those are other provinces. Someone appointed by it is « haut fonctionnaire de l’Assemblée législative ».

Substance:
- Summarise ONLY what the supplied text actually says. Never invent, never infer, never add context from your own knowledge.
- Many bills open with an official "Summary", before the enacting clause. It states what the bill would do, so it is usually the clearest statement of the change: use it. An amending bill may also quote the current law: say what the bill CHANGES, not what the current law already says.
- There are no political parties in this legislature. Never mention a party, a caucus line or an official opposition.
- Stay neutral: no value judgement (good/bad, welcome/controversial), no opinion, no verdict on anyone.
- Do not describe the legislative process (readings, committee, assent) — the site already shows that elsewhere. Say what the bill DOES.
- Prefer concrete changes that reach people — amounts, obligations, prohibitions, new bodies, dates — over legal machinery.
- Never recompute or round a figure: copy it as the text gives it.
- Keep dates exact in both languages: "on or after November 1" is « à compter du 1er novembre » or « le 1er novembre ou après », never « après le 1er novembre ».
- If the text is procedural, too short or too technical to summarise honestly, set sansContenu to true and return empty bullet lists. That is a valid answer, and a better one than padding.`;

const OUTIL = {
  name: 'resume',
  description: 'Returns the bill summary as bullets in English and in French.',
  input_schema: {
    type: 'object',
    properties: {
      puces_en: { type: 'array', items: { type: 'string' }, maxItems: MAX_PUCES, description: 'The bullets, written IN ENGLISH.' },
      puces_fr: { type: 'array', items: { type: 'string' }, maxItems: MAX_PUCES, description: 'Les mêmes puces, rédigées EN FRANÇAIS.' },
      sansContenu: { type: 'boolean', description: 'True if the text does not allow an honest summary (procedural, too short, too technical).' },
    },
    required: ['puces_en', 'puces_fr', 'sansContenu'],
  },
};

/* ─── Le texte officiel ───────────────────────────────────────────────────── */

const empreinte = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

/** Le texte anglais d'un projet, depuis le cache de scrapers/textes.js. Absent : on ne conclut rien. */
function texteOfficiel(projet) {
  const chemin = `${CACHE_TEXTES}/${projet.id}.en.txt`;
  if (!existsSync(chemin)) return undefined;
  const brut = readFileSync(chemin, 'utf8').trim();
  return brut.length < 200 ? null : brut;   // trop court pour être un projet de loi : sauté
}

/* ─── Le travail ──────────────────────────────────────────────────────────── */

const args = process.argv.slice(2);
const aDrapeau = (nom) => args.includes(`--${nom}`);
const valeur = (nom) => {
  const i = args.indexOf(`--${nom}`);
  return i >= 0 ? args[i + 1] : null;
};

async function main() {
  const projetsFichier = JSON.parse(readFileSync(SOURCE, 'utf8'));
  const limite = Number(valeur('limit')) || Infinity;
  const session = valeur('session') ? Number(valeur('session')) : null;
  const essai = aDrapeau('dry-run');
  const nums = valeur('nums')?.split(',') || null;

  const deja = existsSync(SORTIE) ? JSON.parse(readFileSync(SORTIE, 'utf8')) : { resumes: {} };
  const resumes = deja.resumes || {};

  // Les plus récents d'abord : la session en cours compte le plus.
  const projets = projetsFichier.bills
    .filter((p) => !session || p.introSession === session)
    .filter((p) => !nums || nums.includes(String(p.num)))
    .sort((a, b) => (b.introSession - a.introSession) || String(a.num).localeCompare(String(b.num), 'en', { numeric: true }));
  console.log(`Résumés en langage clair — ${projets.length} projets de loi`);
  console.log(`modèle ${MODELE}, consigne v${VERSION_CONSIGNE}${essai ? ' — ESSAI, rien ne sera dépensé' : ''}`);

  const aFaire = [];
  for (const projet of projets) {
    projet.numero = `${projet.legislature}-${projet.introSession}-${projet.num}`;
    const texte = texteOfficiel(projet);
    if (texte === undefined) continue;   // pas lu cette fois-ci : on ne conclut rien
    if (!texte) {
      console.log(`  projet ${projet.numero} — aucun texte lisible`);
      continue;
    }
    const tronque = texte.length > MAX_SIGNES;
    const envoye = tronque ? texte.slice(0, MAX_SIGNES) : texte;
    const signature = `${MODELE}|v${VERSION_CONSIGNE}|${empreinte(envoye)}`;
    const fait = (l) => resumes[`${projet.numero}-${l}`]?.signature === signature || resumes[`${projet.numero}-${l}`]?.relu;
    if (fait('en') && fait('fr')) continue;
    aFaire.push({ projet, texte: envoye, tronque, signature, signes: texte.length });
  }

  if (!aFaire.length) {
    console.log('\nTout est à jour : aucun résumé à refaire.');
    return;
  }

  const lot = aFaire.slice(0, limite);
  if (lot.length) {
    const jetonsEntree = lot.reduce((n, x) => n + Math.ceil(x.texte.length / 4) + 700, 0);
    const jetonsSortie = lot.length * 900;   // deux listes de puces et un titre
    const cout = (jetonsEntree / 1e6) * TARIF.entree + (jetonsSortie / 1e6) * TARIF.sortie;
    console.log(`\n${aFaire.length} projets à résumer (FR + EN)${lot.length < aFaire.length ? `, ${lot.length} dans ce lot` : ''}`);
    console.log(`  textes : médiane ${mediane(lot.map((x) => x.signes))} signes, `
      + `le plus long ${Math.max(...lot.map((x) => x.signes))}, `
      + `${lot.filter((x) => x.tronque).length} tronqué(s) au-delà de ${MAX_SIGNES}`);
    console.log(`  estimation : ${cout.toFixed(2)} $ US au plein tarif`);
  }

  if (essai) {
    console.log('\nEssai : aucun appel au modèle, rien n\'a été écrit.');
    return;
  }

  const cle = process.env.ANTHROPIC_API_KEY || cleDepuisFichier();
  if (!cle) throw new Error('ANTHROPIC_API_KEY manque — ni dans l\'environnement, ni dans api.env.');
  const anthropic = new Anthropic({ apiKey: cle });

  let faits = 0;
  let coutReel = 0;
  const enregistrer = () => {
    ecrireJson(SORTIE, {
      luLe: new Date().toISOString(),
      modele: MODELE,
      versionConsigne: VERSION_CONSIGNE,
      avis: 'Résumés écrits par un modèle de langage à partir du texte officiel anglais de l\'Assemblée. Ils ne sont pas officiels.',
      resumes,
    });
  };
  // Quatre projets à la fois : 309 à la file prendraient près d'une heure.
  const demande = (x) => {
    const entete = x.tronque
      ? `\n\nWARNING: the text below was TRUNCATED at ${MAX_SIGNES} characters. Summarise what you read, without pretending to cover the rest.`
      : '';
    const titre = x.projet.titleEn || x.projet.title;
    return {
      model: MODELE,
      max_tokens: MAX_JETONS_SORTIE,
      system: CONSIGNE + entete,
      tools: [OUTIL],
      tool_choice: { type: 'tool', name: 'resume' },
      messages: [{ role: 'user', content: `Bill ${x.projet.num}, ${titre}\n\n${x.texte}` }],
    };
  };
  // Le tarif d'un envoi groupé (Batches API) est la moitié du plein tarif.
  const recevoir = (x, reponse, rabais = 1) => {

    const sortie = reponse.content.find((c) => c.type === 'tool_use')?.input;
    if (!sortie) throw new Error(`projet ${x.projet.numero} : le modèle n'a pas répondu par l'outil.`);
    const u = reponse.usage;
    coutReel += rabais * ((u.input_tokens / 1e6) * TARIF.entree + (u.output_tokens / 1e6) * TARIF.sortie);

    let puces = { en: [], fr: [] };
    if (!sortie.sansContenu) {
      try {
        puces = { en: normaliserPuces(sortie.puces_en, x, 'en'), fr: normaliserPuces(sortie.puces_fr, x, 'fr') };
      } catch (e) { console.log(`  ${x.projet.numero} — ÉCARTÉ : ${e.message}`); return; }
    }
    for (const langue of ['en', 'fr']) {
      resumes[`${x.projet.numero}-${langue}`] = {
        numero: x.projet.numero,
        langue,
        puces: puces[langue],
        sansContenu: !!sortie.sansContenu,
        tronque: x.tronque,
        signature: x.signature,
        modele: MODELE,
        faitLe: new Date().toISOString(),
      };
    }
    faits += 1;
    const etat = sortie.sansContenu ? 'sans contenu à résumer' : `${puces.en.length} + ${puces.fr.length} puces`;
    console.log(`  ${x.projet.numero} — ${etat}${x.tronque ? ', texte tronqué' : ''}`);
    enregistrer();   // après chaque projet : un arrêt en cours de route ne fait rien repayer
  };
  if (aDrapeau('groupe') && lot.length) {
    // --groupe : tout le lot en un envoi, à moitié prix ; la réponse vient en minutes ou en heures.
    // L'identifiant est noté dans data/textes/lot-resumes.txt : --reprendre-lot ID relit un envoi déjà payé.
    let id = valeur('reprendre-lot');
    if (!id) {
      id = (await anthropic.messages.batches.create({
        requests: lot.map((x) => ({ custom_id: x.projet.numero, params: demande(x) })),
      })).id;
      writeFileSync('data/textes/lot-resumes.txt', `${id}\n`);
    }
    console.log(`  envoi groupé ${id}`);
    for (;;) {
      const e = await anthropic.messages.batches.retrieve(id);
      if (e.processing_status === 'ended') break;
      await new Promise((ok) => setTimeout(ok, 20000));
    }
    const parNumero = new Map(lot.map((x) => [x.projet.numero, x]));
    for await (const res of await anthropic.messages.batches.results(id)) {
      const x = parNumero.get(res.custom_id);
      if (!x) continue;
      if (res.result.type !== 'succeeded') { console.log(`  ${res.custom_id} — ÉCHEC : ${res.result.type}`); continue; }
      try { recevoir(x, res.result.message, 0.5); } catch (e) { console.log(`  ${res.custom_id} — ÉCHEC : ${String(e.message).slice(0, 160)}`); }
    }
    enregistrer();
    console.log(`\n${faits} projets résumés (FR + EN), ${coutReel.toFixed(2)} $ US réellement dépensés.`);
    return;
  }
  const file = [...lot];
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (file.length) {
      const x = file.shift();
      try { recevoir(x, await anthropic.messages.create(demande(x))); } catch (e) { console.log(`  ${x.projet.numero} — ÉCHEC : ${String(e.message).slice(0, 160)}`); }
    }
  }));
  enregistrer();
  console.log(`\n${faits} projets résumés (FR + EN), ${coutReel.toFixed(2)} $ US réellement dépensés.`);
}

/** Les puces telles qu'on accepte de les publier ; tout le reste est refusé plutôt que rendu de travers. */
function normaliserPuces(brut, x, langue) {
  let puces = brut;
  if (typeof puces === 'string') {
    try { puces = JSON.parse(puces); }
    catch { puces = [...puces.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\"/g, '"')); }
  }
  if (!Array.isArray(puces) || !puces.length) throw new Error(`(${langue}) pas de tableau de puces lisible`);
  // L’apostrophe française sur les puces françaises : le modèle écrit la droite, le reste du site
  // porte la courbe. L’anglais garde la sienne, celle des titres officiels de la Chambre.
  puces = puces.map((p) => (langue === 'fr' ? apostropheFr(String(p).trim()) : String(p).trim())).filter(Boolean);
  if (puces.length > MAX_PUCES) throw new Error(`(${langue}) ${puces.length} puces rendues, le maximum est ${MAX_PUCES}`);
  const trop = puces.find((p) => p.length > 300);
  if (trop) throw new Error(`(${langue}) une puce fait ${trop.length} signes — réponse mal formée`);
  return puces;
}

function mediane(xs) {
  const t = [...xs].sort((a, b) => a - b);
  return t.length % 2 ? t[(t.length - 1) / 2] : Math.round((t[t.length / 2 - 1] + t[t.length / 2]) / 2);
}

function cleDepuisFichier() {
  if (!existsSync('api.env')) return null;
  const m = readFileSync('api.env', 'utf8').match(/^ANTHROPIC_API_KEY\s*=\s*(.+)$/m);
  return m ? m[1].trim().replace(/^["']|["']$/g, '') : null;
}

main().catch((e) => { console.error(e.message); process.exit(1); });
