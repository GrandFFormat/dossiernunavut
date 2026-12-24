// Les votes par appel nominal, assemblés depuis data/hansard.json (scrapers/hansard.js). Aucune lecture réseau.
//
// Le greffe nomme les membres par CIRCONSCRIPTION. On retrouve la personne qui l'occupait LE JOUR DU
// VOTE : Inuvik Twin Lakes a changé de titulaire en 2026 (Lesa Semmler jusqu'au 17 septembre, siège
// vacant, puis Mataya Gillis, assermentée le 4 décembre). Une circonscription inconnue, ou nommée
// pendant une vacance, écarte le vote : il est listé, jamais publié à moitié.
//
// Le fichier de sortie garde exactement la forme attendue par scrapers/build-votes-data.js.

import { readFileSync, writeFileSync } from 'node:fs';
import { cleCirco, LEGISLATURE, SESSION, HOTE } from './nt-commun.js';

// Les graphies du Hansard qui ne sont pas celles des fiches, relevées une à une.
const GRAPHIES = { dehcho: 'dehcho', tunedhewiilideh: 'tunedhewiilideh', tunedhe: 'tunedhewiilideh', tunedhewiiliideh: 'tunedhewiilideh', inuviktwinlake: 'inuviktwinlakes' };
const ETAPES = [
  [/second reading/i, 'Deuxième lecture', 'Second Reading', true],
  [/third reading/i, 'Troisième lecture', 'Third Reading', true],
  [/first reading/i, 'Première lecture', 'First Reading', true],
  [/committee of the whole/i, 'Comité plénier', 'Committee of the Whole', false],
  [/motion/i, 'Motion', 'Motion', false],
];

const { deputes, anciens = [] } = JSON.parse(readFileSync('data/deputes.json', 'utf-8'));
const { bills } = JSON.parse(readFileSync('data/bills.json', 'utf-8'));
const hansard = JSON.parse(readFileSync('data/hansard.json', 'utf-8'));
const speaker = deputes.find((d) => d.role === 'speaker') ?? null;
const personnes = [...anciens, ...deputes];
const quand = (nom, date) => {
  const c = cleCirco(nom), cle = GRAPHIES[c] ?? c;
  return personnes.find((p) => cleCirco(p.riding) === cle && (!p.jusquAu || date <= p.jusquAu) && (!p.depuis || date >= p.depuis)) ?? null;
};

// « Motion 101-20(1) : … » dit déjà que c'est une motion : on ne le répète pas.
const titre = (etape, sujet) => (!sujet ? etape : /^Motion\b/i.test(sujet) ? sujet : `${etape} – ${sujet}`);

const votes = [], rejetes = [];
const seances = Object.values(hansard.seances).filter((s) => s.votes).sort((a, b) => a.date.localeCompare(b.date) || a.page.localeCompare(b.page));
for (const s of seances) {
  for (const r of s.rates ?? []) rejetes.push(`${s.date} : ${r}`);
  s.votes.forEach((v) => {
    const raisons = [];
    const camp = (noms) => noms.map((n) => {
      const d = quand(n, s.date);
      if (!d) raisons.push(`« ${n} » ne se rattache à personne ce jour-là`);
      return d && { assnatId: d.assnatId, lastName: d.officiel.split(',')[0], riding: d.riding, party: null };
    });
    const [pour, contre, abstentions] = [camp(v.pour), camp(v.contre), camp(v.abstentions)];
    const ids = [...pour, ...contre, ...abstentions].filter(Boolean).map((p) => p.assnatId);
    if (new Set(ids).size !== ids.length) raisons.push('une même personne apparaît deux fois');
    const sujet = String(v.sujet ?? '').replace(/,?\s*\b(?:Carried|Defeated|Deemed Read)\s*$/i, '').trim();
    if (raisons.length) { rejetes.push(`${s.date} : ${sujet || v.section} : ${[...new Set(raisons)].join(' ; ')}`); return; }
    const [, stage, stageEn, dePL] = ETAPES.find(([re]) => re.test(v.section ?? '')) ?? [null, 'Vote par appel nominal', 'Recorded vote', false];
    const num = dePL || /^Bill\s+\d+/i.test(sujet) ? Number(sujet.match(/^Bill\s+(\d+)/i)?.[1]) || null : null;
    const bill = num ? bills.find((b) => b.num === num && (!b.presentedOn || b.presentedOn <= s.date)) ?? null : null;
    const totals = { pour: pour.length, contre: contre.length, abstentions: abstentions.length };
    const annonce = /,?\s*Carried\s*$/i.test(v.sujet ?? '') ? 'adopte' : /Defeated\s*$/i.test(v.sujet ?? '') ? 'rejete' : null;
    const subject = bill ? `Projet de loi ${bill.num}, ${bill.title || bill.titleEn}` : sujet || null;   // une motion garde son titre anglais, le seul publié
    const subjectEn = bill ? `Bill ${bill.num}, ${bill.titleEn}` : sujet || null;
    votes.push({
      legislature: LEGISLATURE, session: SESSION, num: votes.length + 1, url: s.page, date: s.date,
      title: titre(stage, subject), titleEn: titre(stageEn, subjectEn),
      stage, stageEn, subject, subjectEn, extrait: null, billNum: bill?.num ?? null,
      resultat: v.issue ?? annonce ?? (totals.pour > totals.contre ? 'adopte' : 'rejete'),
      totals, presidence: speaker?.assnatId ?? null, pour, contre, abstentions,
      ...(v.annonce ? {} : { avertissement: 'Le Hansard ne donne pas le total annoncé : le décompte est celui des noms lus.', avertissementEn: 'Hansard does not give the announced total: the count is that of the names read.' }),
    });
  });
}
writeFileSync('data/votes.json', JSON.stringify({
  legislature: LEGISLATURE, source: `${HOTE}/documents-proceedings/hansard`, scrapedAt: hansard.scrapedAt,
  note: 'Votes par appel nominal lus dans le Hansard, séance par séance. La plupart des décisions se prennent à main levée, sans liste de noms.',
  seancesLues: seances.length, seancesAnnoncees: hansard.annoncees,
  seancesIllisibles: Object.values(hansard.seances).filter((s) => !s.votes).map((s) => s.date),
  votesNonPublies: rejetes, avertissements: [], count: votes.length, votes,
}, null, 1) + '\n');
console.log(`${votes.length} votes publiés, dont ${votes.filter((v) => v.billNum).length} sur un projet de loi · ${rejetes.length} écartés · ${votes.filter((v) => v.totals.abstentions).length} avec abstentions`);
for (const r of rejetes) console.log(`  ⚠ ${r}`);
