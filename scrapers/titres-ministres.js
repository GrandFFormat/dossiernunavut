// Les titres français du Conseil exécutif. TRADUITS PAR DOSSIERNWT, pas officiels : les pages lues
// ne les donnent qu'en anglais. Le site le dit sous la liste. Un titre absent d'ici reste en anglais.
const FR = {
  'Premier': 'Premier ministre',
  'Deputy Premier': 'Vice-première ministre',
  'Government House Leader': 'Leader du gouvernement à l’Assemblée',
  'Minister of Executive and Indigenous Affairs': 'Ministre de l’Exécutif et des Affaires autochtones',
  'Minister of Infrastructure': 'Ministre de l’Infrastructure',
  'Minister of Municipal and Community Affairs': 'Ministre des Affaires municipales et communautaires',
  'Minister Responsible for the Workers’ Safety and Compensation Commission': 'Ministre responsable de la Commission de la sécurité au travail et de l’indemnisation des travailleurs',
  'Minister Responsible for the Public Utilities Board': 'Ministre responsable de la Régie des entreprises de service public',
  'Minister of Health and Social Services': 'Ministre de la Santé et des Services sociaux',
  'Minister of Industry, Tourism and Investment': 'Ministre de l’Industrie, du Tourisme et de l’Investissement',
  'Minister of Education, Culture and Employment': 'Ministre de l’Éducation, de la Culture et de la Formation',
  'Minister Responsible for Housing Northwest Territories': 'Ministre responsable d’Habitation TNO',
  'Minister Responsible for the Status of Women': 'Ministre responsable de la Condition féminine',
  'Minister of Environment and Climate Change': 'Ministre de l’Environnement et du Changement climatique',
  'Minister of Justice': 'Ministre de la Justice',
  'Minister of Finance': 'Ministre des Finances',
  'Minister of Strategic Infrastructure, Energy and Supply Chains': 'Ministre des Infrastructures stratégiques, de l’Énergie et des Chaînes d’approvisionnement',
  'Minister Responsible for the Northwest Territories Power Corporation': 'Ministre responsable de la Société d’énergie des Territoires du Nord-Ouest',
};
const cle = (t) => t.replace(/'/g, '’').trim();
/** Les titres d'une personne en français, ou null s'il en manque un seul (la page montre alors l'anglais). */
export const titresFr = (postes) => (postes.length && postes.every((p) => FR[cle(p)]) ? postes.map((p) => FR[cle(p)]).join(' · ') : null);
