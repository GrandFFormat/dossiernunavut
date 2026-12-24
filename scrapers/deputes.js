// Les 22 député·e·s, la présidence et le Conseil exécutif du Nunavut (24 déc. 2026).
//
// LA LISTE. /members/mla, en anglais et en français : quatre groupes (présidence, premier ministre,
// Cabinet, député·e·s), chacun avec le nom, la circonscription et l'adresse de la fiche.
// LA FICHE. /node/N et /fr/node/N : fonctions officielles dans les deux langues, téléphone, courriel.
// LE CONTRÔLE. 22 sièges (loi électorale) : au-delà, ou deux personnes pour une circonscription, on
// n'écrit rien. La liste française doit compter les mêmes fiches que l'anglaise.
// PAS DE PARTIS : gouvernement de consensus. PAS DE PHOTOS : on ne les copie pas tant que le greffe ne
// l'a pas confirmé (la permission de reproduire est écrite sous la liste des projets de loi seulement).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { load } from 'cheerio';
import { lire, texte, plierNom, cleNom, cleCirco, absolue, apostropheFr, HOTE } from './nu-commun.js';

const LISTE = '/members/mla';
const IDS_PATH = 'data/deputes-ids.json';
const SIEGES = 22;
const sansHonorable = (n) => n.replace(/^(The\s+)?Hon(ourable|\.)\s+/i, '').replace(/^L[’']honorable\s+/i, '').trim();

/** Une page de liste : [{ groupe, nom, circo, node }]. */
function lireListe(html) {
  const $ = load(html);
  const gens = [];
  let groupe = null;
  $('.view-member .view-content').children().each((_, e) => {
    if (e.tagName === 'h3') { groupe = texte($(e).html()); return; }
    const node = ($(e).find('a[href*="/node/"]').first().attr('href') || '').match(/\/node\/(\d+)$/)?.[1];
    const nom = texte($(e).find('.views-field-field-member-name').html());
    const circo = texte($(e).find('.views-field-field-member-mla .field-content').html());
    if (node && nom) gens.push({ groupe, nom: sansHonorable(nom), circo, node: +node });
  });
  return gens;
}

function lireFiche(html) {
  const $ = load(html);
  const lignes = (s) => $(s).find('.field__item').map((_, e) => $(e).html().split(/<br\s*\/?>|<\/p>/i).map(texte)).get().filter(Boolean);
  const bureau = lignes('.field--name-field-member-legislative').join(' ');
  const comte = lignes('.field--name-field-member-constituency').join(' ');
  const courriel = (t) => t.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0] ?? null;
  return {
    nom: sansHonorable(texte($('h1').first().html())),
    postes: lignes('.field--name-field-member-duties').map((p) => p.replace(/[;,.]+$/, '')),
    telephone: bureau.match(/\(\d{3}\)\s*\d{3}-\d{4}/)?.[0] ?? null,
    courriel: courriel(bureau) ?? courriel(comte),
  };
}

function attribuerIds(deputes) {   // table APPEND-ONLY : les votes y seraient liés, ne jamais renuméroter
  const table = existsSync(IDS_PATH) ? JSON.parse(readFileSync(IDS_PATH, 'utf-8')) : {};
  let max = Math.max(0, ...Object.values(table));
  for (const d of deputes) d.assnatId = (table[d.slug] ??= ++max);
  writeFileSync(IDS_PATH, JSON.stringify(table, null, 1) + '\n');
}

async function main() {
  mkdirSync('data', { recursive: true });
  const en = lireListe(await lire(LISTE));
  const fr = new Map(lireListe(await lire(`/fr${LISTE}`)).map((p) => [p.node, p]));
  if (!en.length || en.length > SIEGES) throw new Error(`${en.length} personnes lues pour ${SIEGES} sièges — la page a changé de forme`);
  if (fr.size !== en.length) throw new Error(`${en.length} personnes en anglais, ${fr.size} en français`);
  if (new Set(en.map((p) => cleCirco(p.circo))).size !== en.length) throw new Error('deux personnes pour une même circonscription — on n’écrit rien');
  const presidence = en.filter((p) => /^Speaker/i.test(p.groupe));
  const premier = en.filter((p) => /^Premier/i.test(p.groupe));
  const cabinet = en.filter((p) => /^Cabinet/i.test(p.groupe));
  if (premier.length !== 1 || !cabinet.length || presidence.length > 1) throw new Error('présidence, premier ministre ou Cabinet illisibles — on n’écrit rien');
  const executif = new Set([...premier, ...cabinet].map((p) => p.node));

  const deputes = [];
  for (const p of en) {
    const f = lireFiche(await lire(`/node/${p.node}`));
    if (cleNom(f.nom) !== cleNom(p.nom)) throw new Error(`/node/${p.node} : la liste dit « ${p.nom} », la fiche « ${f.nom} »`);
    const estMinistre = executif.has(p.node);
    const f2 = estMinistre ? lireFiche(await lire(`/fr/node/${p.node}`)) : null;
    const mots = p.nom.split(' ');
    deputes.push({
      name: p.nom, officiel: `${mots.at(-1)}, ${mots.slice(0, -1).join(' ')}`, cle: cleNom(p.nom),
      riding: apostropheFr(fr.get(p.node)?.circo || p.circo).replace(/\s+-\s+/g, '-'), ridingEn: p.circo, region: null,
      party: null, partyFull: null, partyFullEn: null,
      fiche: `${HOTE}/node/${p.node}`, ficheFr: `${HOTE}/fr/node/${p.node}`, slug: plierNom(p.nom).replace(/ /g, '-'),
      photo: null, courriel: f.courriel, telephone: f.telephone,
      postes: estMinistre ? f.postes : [], postesFr: f2 ? f2.postes.map(apostropheFr) : [], cabinet: estMinistre, premier: premier[0].node === p.node,
      ...(presidence[0]?.node === p.node ? { role: 'speaker' } : {}),
    });
    if (estMinistre && !f.postes.length) console.log(`  ⚠ ${p.nom} : au Cabinet, aucune fonction sur sa fiche`);
    if (f2 && f2.postes.length !== f.postes.length) console.log(`  ⚠ ${p.nom} : ${f.postes.length} fonctions en anglais, ${f2.postes.length} en français`);
  }
  deputes.sort((a, b) => a.officiel.localeCompare(b.officiel));
  const ancien = existsSync('data/deputes.json') ? JSON.parse(readFileSync('data/deputes.json', 'utf-8')) : null;
  if (ancien && deputes.length < ancien.count - 2) throw new Error(`${deputes.length} membres contre ${ancien.count} hier — on n’écrase pas`);
  attribuerIds(deputes);

  const luLe = new Date().toISOString();
  writeFileSync('data/deputes.json', JSON.stringify({
    source: HOTE + LISTE, sourceFr: `${HOTE}/fr${LISTE}`, scrapedAt: luLe, sieges: SIEGES, siegesVerifie: deputes.length === SIEGES,
    avis: 'Liste et fiches officielles de l’Assemblée législative du Nunavut (assembly.nu.ca), lues en anglais et en français. Gouvernement de consensus : aucun parti.',
    count: deputes.length, parParti: {}, deputes, anciens: [],
  }, null, 1) + '\n');
  writeFileSync('data/deputes-contacts.json', JSON.stringify({
    source: HOTE + LISTE, scrapedAt: luLe, note: 'Courriel et téléphone du bureau à l’Assemblée, tels que publiés sur la fiche officielle.',
    count: deputes.length, contacts: deputes.map((d) => ({ name: d.name, email: d.courriel, telephone: d.telephone, fiche: d.fiche })),
  }, null, 1) + '\n');
  const ministers = deputes.filter((d) => d.cabinet).map((d) => ({
    name: d.name, cle: d.cle, slug: d.slug, role: d.postesFr.join(' · ') || null, roleEn: d.postes.join(' · '), rolesEn: d.postes, rolesFr: d.postesFr,
    premier: d.premier, party: null, riding: d.riding, courriel: d.courriel, fiche: d.fiche, photo: null,
  }));
  writeFileSync('data/ministers.json', JSON.stringify({
    source: HOTE + LISTE, sourceFr: `${HOTE}/fr${LISTE}`, scrapedAt: luLe,
    avis: 'Fonctions lues sur la fiche officielle de chaque ministre, dans les deux langues.',
    count: ministers.length, crochetsCabinet: ministers.length, nonJoints: 0, ministers,
  }, null, 1) + '\n');
  console.log(`${deputes.length}/${SIEGES} sièges, ${ministers.length} au Conseil exécutif, présidence : ${deputes.find((d) => d.role === 'speaker')?.name ?? '⚠ vacante'}`);
  for (const d of deputes) console.log(`  ${d.name} · ${d.riding} · ${d.courriel ?? '—'} · ${d.postesFr.join(' | ')}`);
}
main().catch((e) => { console.error('deputes.js :', e.message); process.exit(1); });
