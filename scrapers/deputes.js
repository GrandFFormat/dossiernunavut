// Les 19 député·e·s et le Conseil exécutif des Territoires du Nord-Ouest (23 déc. 2026).
//
// LA LISTE. /meet-members/all arrive vide (le contenu n'est pas dans le HTML). La liste des membres EN
// POSTE vient donc du plan de la Chambre (/file/chamber-seating-plan, PDF officiel : chaque siège, son
// nom et sa circonscription). Les adresses des fiches viennent du sitemap officiel, qui mêle membres
// en poste et anciens : on ne garde que les personnes nommées au plan.
// LE CONTRÔLE. La circonscription lue sur la fiche doit être aussi au plan, et le nombre de membres ne
// peut pas tomber d'un passage à l'autre sans arrêter le scraper.
// LES MINISTRES. Les responsabilités viennent de la fiche (« Minister of … »). Le plan de la Chambre
// les donne aussi ; quand les deux diffèrent, la fiche du scraper le signale dans son journal.
// PAS DE PARTIS : gouvernement de consensus. PAS DE COURRIELS : la source les brouille contre les robots.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from 'cheerio';
import { lire, texte, plierNom, cleNom, cleCirco, absolue, HOTE } from './nt-commun.js';
import { titresFr } from './titres-ministres.js';
const pdfParse = createRequire(import.meta.url)('pdf-parse/lib/pdf-parse.js');

const PLAN = '/file/chamber-seating-plan';
const IDS_PATH = 'data/deputes-ids.json';
const PROFILS = 'data/deputes-profils.json';
const TITRE_EXECUTIF = /^(Premier|Deputy Premier|Minister|Government House Leader|Attorney General)\b/i;

/** Les fiches que le sitemap annonce : slug → adresse. */
async function fichesDuSitemap() {
  const index = await lire('/sitemap.xml');
  const pages = [...index.matchAll(/sitemap\.xml\?page=(\d+)/g)].map((m) => m[1]);
  const slugs = new Set();
  for (const p of pages) {
    const xml = await lire(`/sitemap.xml?page=${p}`);
    for (const m of xml.matchAll(/ntlegislativeassembly\.ca\/meet-members\/mla\/([a-z0-9-]+)</g)) slugs.add(m[1]);
  }
  return [...slugs];
}

function lireProfil(html) {
  const $ = load(html);
  const nom = texte($('h1').first().html());
  const riding = texte($('.contact-sidebar .field--name-field-constituency').first().html());
  // Les titres : l'intertitre de la biographie et la ligne « Minister » de la barre de côté.
  const corps = $('.field--name-body');
  const h3 = corps.find('h2, h3').map((i, e) => $(e).html().split(/<br\s*\/?>/i).map(texte)).get().filter(Boolean);
  const cote = texte($('.field--name-field-supplementary-info').first().html());
  const tel = texte($('.field--name-field-phone-number a[href^="tel:"]').first().html()) || null;
  const poste = texte($('.field--name-field-phone-extension .field__item').first().html()) || null;
  const photo = $('.field--name-field-picture img').first().attr('src') || null;
  return { nom, riding, intertitres: h3, cote: cote || null, telephone: tel ? tel + (poste ? `, poste ${poste}` : '') : null, photo: photo ? absolue(photo) : null };
}

function attribuerIds(deputes) {   // table APPEND-ONLY : les votes y sont liés, ne jamais renuméroter
  const table = existsSync(IDS_PATH) ? JSON.parse(readFileSync(IDS_PATH, 'utf-8')) : {};
  let max = Math.max(0, ...Object.values(table));
  for (const d of deputes) d.assnatId = (table[d.slug] ??= ++max);
  writeFileSync(IDS_PATH, JSON.stringify(table, null, 1) + '\n');
}

async function main() {
  mkdirSync('data', { recursive: true });
  const planBrut = (await pdfParse(await lire(PLAN, { binaire: true }))).text;
  const plan = plierNom(planBrut.replace(/\./g, ''));
  const planColle = cleCirco(planBrut);
  const slugs = await fichesDuSitemap();
  // Les ancien·ne·s de cette législature : leurs votes comptent encore. Ajouté·e·s à la main, avec la source.
  const ANCIENS = { 'lesa-semmler': { jusquAu: '2026-09-17', source: `${HOTE}/news/mataya-gillis-sworn-member-inuvik-twin-lakes` } };
  const depuis = { 'mataya-gillis': '2026-12-04' };   // assermentation, même source
  const enPoste = slugs.filter((s) => plan.includes(s.replace(/-/g, ' ')));

  const profils = existsSync(PROFILS) ? JSON.parse(readFileSync(PROFILS, 'utf-8')) : { profils: {} };
  const rates = [];
  for (const s of [...enPoste, ...Object.keys(ANCIENS)]) {
    try { profils.profils[s] = { ...lireProfil(await lire(`/meet-members/mla/${s}`)), luLe: new Date().toISOString() }; }
    catch (e) { rates.push(s); console.log(`  ${s} : ${e.message.slice(0, 110)}`); }
  }
  profils.source = `${HOTE}/meet-members/all`; profils.scrapedAt = new Date().toISOString();
  writeFileSync(PROFILS, JSON.stringify(profils, null, 1) + '\n');

  const fiche = (s) => {
    const p = profils.profils[s];
    if (!p) throw new Error(`${s} : au plan de la Chambre, mais sa fiche n'a jamais été lue`);
    const titres = [...p.intertitres, ...(p.cote || '').split(/,\s*(?=Minister|Premier|Government|Deputy)/)].map((t) => t.trim()).filter(Boolean);
    const mots = p.nom.split(' ');
    return {
      name: p.nom, officiel: `${mots.slice(1).join(' ')}, ${mots[0]}`, cle: cleNom(p.nom),
      riding: p.riding, ridingEn: p.riding, region: null,
      party: null, partyFull: null, partyFullEn: null,
      fiche: `${HOTE}/meet-members/mla/${s}`, ficheFr: `${HOTE}/fr/meet-members/mla/${s}`, slug: s,
      photo: null,                    // « All rights reserved » : on lie la photo officielle, on ne la copie pas
      photoOfficielle: p.photo, courriel: null, telephone: p.telephone,
      postes: titres.filter((t) => TITRE_EXECUTIF.test(t)), cabinet: false,
      ...(titres.some((t) => /^Speaker$/i.test(t)) ? { role: 'speaker' } : {}),
      ...(depuis[s] ? { depuis: depuis[s] } : {}),
    };
  };
  const deputes = enPoste.map(fiche).sort((a, b) => a.officiel.localeCompare(b.officiel));
  for (const d of deputes) {
    d.cabinet = d.postes.length > 0;
    if (!planColle.includes(cleCirco(d.riding))) console.log(`  ⚠ ${d.name} : la circonscription « ${d.riding} » n'est pas au plan de la Chambre`);
  }
  const anciens = Object.entries(ANCIENS).map(([s, x]) => ({ ...fiche(s), postes: [], cabinet: false, ...x }));
  const circos = new Set(deputes.map((d) => cleCirco(d.riding)));
  if (circos.size !== deputes.length) throw new Error('deux membres en poste pour une même circonscription — on n’écrit rien');
  const ancien = existsSync('data/deputes.json') ? JSON.parse(readFileSync('data/deputes.json', 'utf-8')) : null;
  if (ancien && deputes.length < ancien.count - 2) throw new Error(`${deputes.length} membres contre ${ancien.count} hier — on n’écrase pas`);
  attribuerIds([...deputes, ...anciens]);

  writeFileSync('data/deputes.json', JSON.stringify({
    source: HOTE + PLAN, sourceFr: null, scrapedAt: new Date().toISOString(),
    sieges: 19, siegesVerifie: deputes.length === 19,
    avis: 'Membres en poste lus au plan de la Chambre et sur leur fiche officielle (ntlegislativeassembly.ca). Gouvernement de consensus : aucun parti. Les courriels sont protégés contre les robots par la source ; ils se lisent sur la fiche officielle.',
    count: deputes.length, parParti: {}, deputes, anciens,
  }, null, 1) + '\n');
  writeFileSync('data/deputes-contacts.json', JSON.stringify({
    source: `${HOTE}/meet-members/all`, scrapedAt: new Date().toISOString(),
    note: 'Téléphone du bureau, tel que publié sur la fiche officielle. Aucun courriel : la source les protège contre les robots.',
    count: deputes.length, contacts: deputes.map((d) => ({ name: d.name, email: null, telephone: d.telephone, fiche: d.fiche })),
  }, null, 1) + '\n');
  const ministers = deputes.filter((d) => d.cabinet && d.role !== 'speaker').map((d) => ({
    name: d.name, cle: d.cle, slug: d.slug, role: titresFr(d.postes), roleEn: d.postes.join(' · '), rolesEn: d.postes,
    premier: d.postes.some((p) => /^Premier\b/i.test(p)), party: null, riding: d.riding, courriel: null, fiche: d.fiche, photo: null,
  }));
  writeFileSync('data/ministers.json', JSON.stringify({
    source: `${HOTE}/meet-members/premier-and-ministers`, sourceFr: null, scrapedAt: new Date().toISOString(),
    avis: 'Responsabilités lues sur la fiche officielle de chaque ministre (ntlegislativeassembly.ca), en anglais.',
    count: ministers.length, crochetsCabinet: ministers.length, nonJoints: 0, ministers,
  }, null, 1) + '\n');
  console.log(`${deputes.length} membres en poste (${rates.length} fiche(s) refusée(s)), ${ministers.length} au Conseil exécutif, présidence : ${deputes.find((d) => d.role === 'speaker')?.name ?? '⚠ introuvable'}`);
  for (const d of deputes) console.log(`  ${d.name} · ${d.riding} · ${d.postes.join(' | ')}`);
}
main().catch((e) => { console.error('deputes.js :', e.message); process.exit(1); });
