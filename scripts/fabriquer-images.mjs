// Fabrique l'icône et l'image de partage de DossierNWT, avec Chromium (Playwright).
//
//   commun/nt.svg                     l'icône vectorielle (onglet du navigateur)
//   commun/nt-48.png, nt-512.png      les deux tailles que gabarit.html appelle
//   commun/nt-180.png                 plus appelé par aucune page .
//   favicon.ico                       un .ico qui contient le PNG de 48 px
//   dossiernwt-partage.png   l'image de partage, 1200 × 630 (format exact de Facebook,
//                                     LinkedIn, Reddit, X)
//
// L'ICÔNE EST LE MONOGRAMME « NWT », PAS UN EMBLÈME (23 déc. 2026). Aucun design n'a été livré pour les
// Territoires du Nord-Ouest : la tuile prend le bleu glacier de la charte et le bandeau son bleu pâle.
//
// Les lettres sont DESSINÉES, pas composées : un favicon ne peut pas dépendre d'une police
// chargée. Hauteur de capitale 34, largeur totale 48, posées à 8,9 dans les 52 unités que le
// bandeau laisse libres. Le bandeau commence à 52 sur 64, soit 13/16 : la frontière tombe pile
// sur un pixel à 16, 32 et 64 px, sans liseré gris d'anticrénelage.
//
// Usage : node scripts/fabriquer-images.mjs   (depuis la racine du dépôt)

import { writeFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

// La charte, telle qu'elle est écrite dans commun/nt.css.
const BLEU = '#006C9E', PALE = '#D3EBF6', PAPIER = '#ffffff', ENCRE = '#1d1f20';

// Aucun double trait d'union dans le commentaire XML ci-dessous : il casserait le parseur, et un
// SVG qui ne se parse pas ne s'affiche pas du tout.
const ICONE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="DossierNWT">
  <!--
    Monogramme NWT, la marque de DossierNWT (23 décembre 2026).
      tuile   ${BLEU}  bleu glacier
      lettres ${PAPIER}  blanc : 5,8:1 sur le bleu
      bandeau ${PALE}  le bleu pâle de la charte
    Refait par scripts/fabriquer-images.mjs, pas à la main.
  -->
  <rect width="64" height="64" fill="${BLEU}"/>
  <g fill="${PAPIER}" transform="translate(6,10)">
    <!-- N, W, T : tracés en polygones, sans police, pour tenir à 16 px. -->
    <path d="M0,0 H5 L10.5,17 V0 H15.5 V32 H10.5 L5,15 V32 H0 Z"/>
    <path d="M17.5,0 H22.5 L24.4,20 L26.7,4 H30.3 L32.6,20 L34.5,0 H39.5 L35.5,32 H30.8 L28.5,16 L26.2,32 H21.5 Z"/>
    <path d="M40.5,0 H53 V5.5 H49.4 V32 H44.1 V5.5 H40.5 Z"/>
  </g>
  <rect y="52" width="64" height="12" fill="${PALE}"/>
</svg>
`;

const police = (f) => pathToFileURL(`commun/polices/${f}`).href;
const COUVERTURE = `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face{font-family:'Barlow';font-weight:600;src:url(${police('barlow-600.woff2')})}
  @font-face{font-family:'Barlow';font-weight:700;src:url(${police('barlow-700.woff2')})}
  @font-face{font-family:'Barlow Condensed';font-weight:700;src:url(${police('barlow-condensed-700.woff2')})}
  *{box-sizing:border-box;margin:0}
  body{width:1200px;height:630px;background:${ENCRE};padding:16px;font-family:Barlow,sans-serif}
  .carte{position:relative;width:100%;height:100%;background:${PAPIER};padding:54px 60px;overflow:hidden}
  .drapeau{position:absolute;left:0;right:0;top:0;height:10px;
    background:${BLEU}}
  h1{font-family:'Barlow Condensed',sans-serif;font-weight:700;font-size:106px;line-height:.9;
     letter-spacing:-.012em;color:${ENCRE};white-space:nowrap}
  h1 b{color:${BLEU};font-weight:700}
  .filet{width:360px;height:7px;background:${ENCRE};margin:30px 0 0}
  /* Une seule bande d'accent, sans emblème : aucun design livré pour les Territoires du Nord-Ouest. */
  .bande{margin:26px 0 0;border:5px solid ${ENCRE};height:214px;background:${BLEU};
         display:flex;align-items:center;justify-content:center;color:${PAPIER};
         font-family:'Barlow Condensed',sans-serif;font-weight:700;font-size:62px;line-height:1.12;letter-spacing:.02em;text-align:center}
  .mention{position:absolute;left:60px;bottom:54px;font-weight:700;font-size:30px;line-height:1.38;
           letter-spacing:.055em;color:#55565a;text-transform:uppercase}
  .adresse{position:absolute;right:60px;bottom:50px;background:${PALE};border:5px solid ${ENCRE};
           box-shadow:11px 11px 0 ${ENCRE};padding:13px 24px;font-weight:700;font-size:31px;
           letter-spacing:.045em;color:${ENCRE}}
</style></head><body><div class="carte">
  <div class="drapeau"></div>
  <h1>DOSSIER<b>NWT</b></h1>
  <div class="filet"></div>
  <div class="bande"><span>TERRITOIRES DU NORD-OUEST<br>NORTHWEST TERRITORIES</span></div>
  <p class="mention">Site citoyen indépendant<br>Independent citizen site</p>
  <p class="adresse">DOSSIERNWT.CA</p>
</div></body></html>`;

// Un .ico n'est qu'un petit en-tête devant une image PNG.
function ico(png, taille) {
  const tete = Buffer.alloc(22);
  tete.writeUInt16LE(0, 0); tete.writeUInt16LE(1, 2); tete.writeUInt16LE(1, 4);
  tete.writeUInt8(taille, 6); tete.writeUInt8(taille, 7); tete.writeUInt8(0, 8); tete.writeUInt8(0, 9);
  tete.writeUInt16LE(1, 10); tete.writeUInt16LE(32, 12);
  tete.writeUInt32LE(png.length, 14); tete.writeUInt32LE(22, 18);
  return Buffer.concat([tete, png]);
}

const navigateur = await chromium.launch();
try {
  writeFileSync('commun/nt.svg', ICONE);
  const page = await navigateur.newPage();
  for (const taille of [48, 180, 512]) {
    await page.setViewportSize({ width: taille, height: taille });
    await page.setContent(`<html><body style="margin:0">${ICONE.replace('<svg ', `<svg width="${taille}" height="${taille}" `)}</body></html>`);
    await page.screenshot({ path: `commun/nt-${taille}.png` });
  }
  writeFileSync('favicon.ico', ico(readFileSync('commun/nt-48.png'), 48));

  await page.setViewportSize({ width: 1200, height: 630 });
  await page.goto(pathToFileURL('scripts/').href);   // les polices locales se chargent depuis file://
  await page.setContent(COUVERTURE, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);

  // Une police absente se remplace en silence par de l'Arial : la capture serait fausse.
  const polices = await page.evaluate(() => ({
    condensed: document.fonts.check('700 100px "Barlow Condensed"'),
    barlow: document.fonts.check('700 30px "Barlow"'),
    titre: Math.round(document.querySelector('h1 b').getBoundingClientRect().right),
  }));
  if (!polices.condensed || !polices.barlow) throw new Error('polices absentes : capture annulée');
  if (polices.titre > 1124) throw new Error(`le titre déborde (${polices.titre} > 1124)`);

  await page.screenshot({ path: 'dossiernwt-partage.png' });
  console.log('images faites : commun/nt.svg, nt-48/180/512.png, favicon.ico, dossiernwt-partage.png');
  console.log(`titre : le mot se termine à ${polices.titre} px sur 1124 de bord utile`);
} finally {
  await navigateur.close();
}
