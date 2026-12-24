// Écrit data/deputes.json, data/ministers.json et data/deputes-contacts.json depuis la saisie du plan officiel de la
// Chambre (data/saisie/plan-chambre.json). AUCUNE lecture réseau. À lancer à la main, tant que
// scrapers/deputes.js ne peut pas lire les fiches ; dès qu'il réussit, il réécrit les mêmes fichiers.
// Même table d'identifiants (data/deputes-ids.json) : les votes y seront liés, on ne renumérote jamais.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { cleNom, HOTE } from './nt-commun.js';
import { titresFr } from './titres-ministres.js';

const plan = JSON.parse(readFileSync('data/saisie/plan-chambre.json', 'utf-8'));
const IDS = 'data/deputes-ids.json';
const table = existsSync(IDS) ? JSON.parse(readFileSync(IDS, 'utf-8')) : {};
let max = Math.max(0, ...Object.values(table));
const particules = { 'jane-weyallon-armstrong': 'Weyallon Armstrong, Jane' };
const deputes = plan.membres.map((m) => {
  const mots = m.nom.split(' ');
  return {
    name: m.nom, officiel: particules[m.slug] ?? `${mots.slice(1).join(' ')}, ${mots[0]}`, cle: cleNom(m.nom),
    riding: m.riding, ridingEn: m.riding, region: null, party: null, partyFull: null, partyFullEn: null,
    fiche: `${HOTE}/meet-members/mla/${m.slug}`, ficheFr: `${HOTE}/fr/meet-members/mla/${m.slug}`, slug: m.slug,
    photo: null, photoOfficielle: null, courriel: null, telephone: null,
    postes: m.postes ?? [], cabinet: Boolean(m.postes), ...(m.role ? { role: m.role } : {}), ...(m.depuis ? { depuis: m.depuis } : {}),
  };
}).sort((a, b) => a.officiel.localeCompare(b.officiel));
const uniques = (k) => new Set(deputes.map((d) => d[k])).size === deputes.length;
if (deputes.length !== plan.sieges || !uniques('riding') || !uniques('slug')) throw new Error('plan-chambre.json : sièges ou circonscriptions incohérents');
for (const d of deputes) d.assnatId = (table[d.slug] ??= ++max);
const ecrire = (f, o) => writeFileSync(f, JSON.stringify(o, null, 1) + '\n');
const lu = `${plan.luLe}T12:00:00.000Z`;
ecrire(IDS, table);
ecrire('data/deputes.json', { source: plan.source, sourceFr: null, scrapedAt: lu, sieges: plan.sieges, siegesVerifie: true,
  avis: 'Lu au plan officiel de la Chambre. Gouvernement de consensus : aucun parti.', count: deputes.length, parParti: {}, deputes, anciens: [] });
ecrire('data/deputes-contacts.json', { source: plan.source, scrapedAt: lu, note: 'Aucun courriel : la source les protège contre les robots.',
  count: deputes.length, contacts: deputes.map((d) => ({ name: d.name, email: null, telephone: null, fiche: d.fiche })) });
const ministers = deputes.filter((d) => d.cabinet).map((d) => ({ name: d.name, cle: d.cle, slug: d.slug, role: titresFr(d.postes), roleEn: d.postes.join(' · '), rolesEn: d.postes,
  premier: d.postes.includes('Premier'), party: null, riding: d.riding, courriel: null, fiche: d.fiche, photo: null }));
ecrire('data/ministers.json', { source: plan.source, sourceFr: null, scrapedAt: lu, avis: 'Responsabilités lues au plan officiel de la Chambre ; titres français traduits par DossierNWT.',
  count: ministers.length, crochetsCabinet: ministers.length, nonJoints: 0, ministers });
console.log(`${deputes.length} député·e·s, ${ministers.length} au Conseil exécutif, sans titre français : ${ministers.filter((m) => !m.role).map((m) => m.name).join(', ') || 'aucun'}`);
