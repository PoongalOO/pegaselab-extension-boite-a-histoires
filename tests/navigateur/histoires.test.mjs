import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { cadreExtension, lancer, ouvrir } from './faux-core.mjs';
import { compiler } from '../compiler.mjs';
import { lireAdts } from '../adts.mjs';

const { modele: m } = await compiler('src/modele.ts');
const DONNEES = join(import.meta.dirname, '..', 'donnees');
const MP3 = readFileSync(join(DONNEES, 'la-440.mp3'));
const ADTS = lireAdts(readFileSync(join(DONNEES, 'la-440.aac')));
const ENCODEUR = { config: [...ADTS.config], trames: ADTS.trames.map((t) => [...t]) };
// PNG d'un pixel
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const IMAGE = '01JD0000000000000000000001';
const NARRATION = '01JD0000000000000000000002';

/** WAV de silence (mono, 8 kHz), en adresse data: */
function wav(secondes) {
  const n = Math.round(8000 * secondes);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return `data:audio/wav;base64,${b.toString('base64')}`;
}

let navigateur;
before(async () => { navigateur = await lancer(); });
after(async () => { await navigateur?.close(); });

async function accessibilite(onglet) {
  const { violations } = await new AxeBuilder({ page: onglet }).analyze();
  return violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

/** Histoire de trois pages, avec couverture et crédits */
function histoire(reglages = {}) {
  const h = m.nouvelleHistoire('Le loup qui voulait voler');
  h.sousTitre = 'Un conte de la classe';
  h.age = '5 ans';
  h.couverture = { fichier: IMAGE, alt: 'Un loup sur une colline' };
  h.credits = { auteurs: ['Classe de CM1'], illustrateurs: ['Léa'], voix: ['Tom'], editeur: 'École Jules-Ferry', collection: 'Contes' };
  h.pages = ['Il était une fois un **loup**.', 'Il regardait les oiseaux.', 'Un jour, il s\'envola.'].map((texte, i) => {
    const pg = m.nouvellePage();
    pg.titre = i === 1 ? 'Les oiseaux' : '';
    pg.blocs = [{ id: `t${i}`, type: 'texte', texte }];
    return pg;
  });
  h.droits = true;
  Object.assign(h.lecture, reglages);
  return h;
}

const projet = (contenu, id = 'p1') => ({ id, titre: contenu.titre, contenu, version: 1, cree: '2026-12-01T10:00:00Z', modifie: '2026-12-01T10:00:00Z', publication: null });

test('mes histoires : création, vues, recherche, accessibilité', async () => {
  const { onglet, cadre, erreurs, core } = await ouvrir(navigateur);
  await cadre.getByText('Aucune histoire pour l\'instant').waitFor();
  assert.deepEqual(await accessibilite(onglet), [], 'liste vide');
  await cadre.getByRole('button', { name: 'Nouvelle histoire' }).click();
  await cadre.getByLabel('Titre de l\'histoire').fill('La lune rousse');
  await cadre.getByRole('button', { name: 'Créer' }).click();
  await cadre.getByRole('heading', { name: 'Couverture' }).waitFor();
  const etat = await core();
  assert.deepEqual(etat.navigations.at(-1), { page: 'edition', parametre: 'p1' });
  assert.equal(etat.projets[0].contenu.modele, 'boite-a-histoires/1');

  await onglet.evaluate(() => window.ouvrirPage('histoires'));
  await cadre.locator('.histoire-carte', { hasText: 'La lune rousse' }).waitFor();
  await cadre.getByRole('button', { name: 'Vue liste' }).click();
  await cadre.getByRole('cell', { name: '1 page' }).waitFor();
  await cadre.getByRole('searchbox').fill('soleil');
  await cadre.getByText('Aucune histoire ne correspond').waitFor();
  assert.deepEqual(await accessibilite(onglet), []);
  assert.deepEqual(erreurs, []);
});

test('éditeur : couverture, crédits, pages et blocs, aperçu non compté, publication avec la couverture en vignette', async () => {
  const h = m.nouvelleHistoire('Brouillon');
  const { onglet, cadre, erreurs, core } = await ouvrir(navigateur, { page: 'edition', parametre: 'p1', projets: [projet(h)] });
  await cadre.getByRole('heading', { name: 'Couverture' }).waitFor();
  await cadre.getByLabel('Titre', { exact: true }).fill('Le loup qui voulait voler');
  await cadre.locator('.champ.fichier', { hasText: 'Image de couverture' }).locator('input[type=file]').setInputFiles({ name: 'loup.png', mimeType: 'image/png', buffer: PNG });
  await cadre.locator('.champ.fichier', { hasText: 'Image de couverture' }).locator('.apercu-image img').waitFor();
  await cadre.getByLabel('Texte alternatif de la couverture').fill('Un loup sur une colline');
  assert.deepEqual(await accessibilite(onglet), [], 'Couverture');

  await cadre.getByRole('button', { name: 'Crédits', exact: true }).click();
  await cadre.getByLabel('Auteurs du texte').fill('Classe de CM1\nMme Martin');
  await cadre.getByLabel('Collection').fill('Contes');

  // deuxième page, avec un bloc Texte, montée en tête
  await cadre.getByRole('button', { name: 'Ajouter une page' }).click();
  await cadre.getByRole('heading', { name: 'Page 2' }).waitFor();
  await cadre.getByLabel('Titre de la page (facultatif)').fill('Le départ');
  await cadre.getByRole('button', { name: 'Ajouter un bloc Texte' }).click();
  await cadre.locator('.bloc-texte textarea').last().fill('Le loup **ouvrit** les ailes.');
  assert.deepEqual(await accessibilite(onglet), [], 'Page');
  await cadre.getByRole('button', { name: 'Monter la page' }).click();
  await cadre.getByRole('heading', { name: 'Page 1' }).waitFor();
  assert.equal(await cadre.locator('.menu-page').first().locator('.menu-titre').textContent(), 'Le départ');

  // aperçu : le livre, sans résultat envoyé
  await cadre.getByRole('button', { name: 'Aperçu', exact: true }).click();
  await cadre.getByRole('heading', { name: 'Le loup qui voulait voler', level: 1 }).waitFor();
  await cadre.getByText('Classe de CM1 et Mme Martin').waitFor();
  await cadre.getByRole('button', { name: 'Commencer la lecture' }).click();
  await cadre.locator('.nav-rang', { hasText: '1 / 2' }).waitFor();
  await cadre.getByText('ouvrit', { exact: true }).waitFor();
  assert.equal(await cadre.locator('.cadre-apercu strong', { hasText: 'ouvrit' }).count(), 1, 'gras rendu');

  // publication : droits exigés, vignette = image de couverture
  await cadre.getByRole('button', { name: 'Publication', exact: true }).click();
  const publier = cadre.getByRole('button', { name: 'Publier l\'histoire' });
  assert.equal(await publier.isDisabled(), true);
  await cadre.getByLabel(/Je détiens les droits/).check();
  await publier.click();
  await cadre.getByText('Histoire publiée : code ext-essai123.').waitFor();
  const etat = await core();
  const contenu = etat.projets[0].contenu;
  assert.equal(etat.vignette, contenu.couverture.fichier);
  assert.match(contenu.couverture.fichier, /^01JD/);
  assert.deepEqual(contenu.credits.auteurs, ['Classe de CM1', 'Mme Martin']);
  assert.equal(contenu.pages[0].titre, 'Le départ');
  assert.equal(contenu.droits, true);
  assert.equal(etat.projets[0].titre, 'Le loup qui voulait voler');
  assert.deepEqual(etat.resultats, [], 'aperçu non compté');
  await cadre.getByRole('heading', { name: 'Intégration web' }).waitFor();
  await cadre.getByText('l\'histoire peut être intégrée dans un site').waitFor();
  assert.deepEqual(await accessibilite(onglet), [], 'Publication');
  assert.deepEqual(erreurs, []);
});

/** Ouvre la page 1 et choisit un son pour sa narration */
async function choisirNarration(options = {}) {
  const essai = await ouvrir(navigateur, { page: 'edition', parametre: 'p1', projets: [projet(histoire())], ...options });
  await essai.cadre.locator('.menu-page').first().click();
  await essai.cadre.getByRole('heading', { name: 'Page 1' }).waitFor();
  await essai.cadre.locator('.champ.fichier', { hasText: 'Son de la narration' }).locator('input[type=file]').setInputFiles({ name: 'la-440.mp3', mimeType: 'audio/mpeg', buffer: MP3 });
  const panneau = essai.cadre.locator('.panneau-son');
  await panneau.waitFor();
  await panneau.getByText('1 s', { exact: true }).waitFor();
  return { ...essai, panneau };
}

/** Fichier déposé, lu dans le faux Core */
async function octetsDeposes(onglet, id) {
  return Buffer.from(await onglet.evaluate(async (i) => [...new Uint8Array(await window.blobsCore[i].arrayBuffer())], id));
}

/** Flux d'un fichier lu par ffprobe, ou null si ffprobe est absent */
function sonde(octets, nom) {
  const dossier = mkdtempSync(join(tmpdir(), 'histoires-'));
  writeFileSync(join(dossier, nom), octets);
  try {
    return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', join(dossier, nom)], { encoding: 'utf8' }));
  } catch (erreur) {
    if (erreur.code === 'ENOENT') return null;
    throw erreur;
  }
}

test('son sans encodeur AAC (Chromium sous Linux) : poids en AAC indiqué, conversion réelle en Opus, fichier .webm déposé et lu', async () => {
  const { onglet, cadre, erreurs, core, panneau } = await choisirNarration();
  await panneau.getByRole('heading', { name: 'Convertir en Opus (.webm) ?' }).waitFor();
  assert.equal(await panneau.locator('dd').nth(1).textContent(), 'MP3');
  assert.equal(await panneau.locator('dd').nth(2).textContent(), '17 Ko');
  await panneau.getByText('Poids obtenu avec l\'AAC (.m4a) : non disponible dans ce navigateur').waitFor();
  const estimations = await panneau.locator('.estimations li').allTextContents();
  assert.match(estimations[0], /^Voix \(64 kb\/s, mono\) : environ 9 Ko \(−4\d %\)$/);
  assert.match(estimations[1], /^Musique \(128 kb\/s, stéréo\) : environ 1[67] Ko/);
  assert.match(estimations[2], /^Voix \(32 kb\/s, mono\) : environ 5 Ko \(−7\d %\)$/);
  assert.match(estimations[3], /^Musique \(96 kb\/s, stéréo\) : environ 1[23] Ko/);
  await panneau.getByText('pas par les iPhone et iPad antérieurs à iOS 17.4').waitFor();
  assert.deepEqual(await accessibilite(onglet), [], 'panneau de conversion');

  // vrai encodeur Opus de Chromium
  await panneau.getByRole('button', { name: 'Convertir : Voix (32 kb/s, mono)' }).click();
  await panneau.getByText('Poids obtenu avec l\'Opus').waitFor();
  assert.match(await panneau.locator('p.succes').textContent(), /^Poids obtenu avec l'Opus : [3-6] Ko au lieu de 17 Ko \(−[6-8]\d %\)\.$/);
  await panneau.getByRole('button', { name: 'Déposer le fichier converti' }).click();
  const lecteur = cadre.locator('.champ.fichier', { hasText: 'Son de la narration' }).locator('audio');
  await lecteur.waitFor();
  // fichier lu par Chromium : durée d'environ une seconde
  await lecteur.evaluate((a) => (a.readyState >= 1 ? null : new Promise((fin, echec) => { a.onloadedmetadata = fin; a.onerror = () => echec(new Error('son illisible')); })));
  const duree = await lecteur.evaluate((a) => a.duration);
  assert.ok(Math.abs(duree - 1) < 0.1, `durée ${duree}`);
  const etat = await core();
  assert.equal(etat.fichiers[0].type, 'audio/webm');
  const octets = await octetsDeposes(onglet, etat.fichiers[0].id);
  assert.deepEqual([...octets.subarray(0, 4)], [0x1a, 0x45, 0xdf, 0xa3]);
  const r = sonde(octets, 'narration.webm');
  if (r) {
    assert.equal(r.streams[0].codec_name, 'opus');
    assert.equal(r.streams[0].channels, 1);
    assert.ok(Math.abs(Number(r.format.duration) - 1) < 0.1, r.format.duration);
  }
  // mise en garde à la publication
  await cadre.getByRole('button', { name: 'Publication', exact: true }).click();
  await cadre.getByText('Un son est au format Opus (.webm)').waitFor();
  assert.deepEqual(erreurs, []);
});

test('navigateur sans encodeur : explication, fichier d\'origine déposé', async () => {
  const { cadre, erreurs, core, panneau } = await choisirNarration({ sansEncodeur: true });
  await panneau.getByText('Ce navigateur ne sait pas convertir les sons').waitFor();
  assert.equal(await panneau.getByRole('button', { name: /^Convertir/ }).count(), 0);
  await panneau.getByRole('button', { name: 'Déposer le fichier d\'origine' }).click();
  await cadre.locator('.champ.fichier', { hasText: 'Son de la narration' }).locator('audio').waitFor();
  const etat = await core();
  assert.equal(etat.fichiers[0].type, 'audio/mpeg');
  assert.equal(etat.fichiers[0].taille, MP3.length);
  assert.deepEqual(erreurs, []);
});

test('son : conversion en AAC (faux encodeur WebCodecs), poids obtenu, fichier .m4a déposé et lisible', async () => {
  const { cadre, onglet, erreurs, core, panneau } = await choisirNarration({ encodeurAac: ENCODEUR });
  await panneau.getByRole('heading', { name: 'Convertir en AAC (.m4a) ?' }).waitFor();
  assert.equal(await panneau.getByText('Poids obtenu avec l\'Opus (.webm)').count(), 0, 'AAC disponible : pas d\'Opus');
  await panneau.getByRole('button', { name: 'Convertir : Musique (128 kb/s, stéréo)' }).waitFor();
  await panneau.getByRole('button', { name: 'Convertir : Voix (64 kb/s, mono)' }).click();
  await panneau.getByText('Poids obtenu avec l\'AAC').waitFor();
  const texte = await panneau.locator('p.succes').textContent();
  assert.match(texte, /^Poids obtenu avec l'AAC : 9 Ko au lieu de 17 Ko \(−4\d %\)\.$/);
  const extension = cadreExtension(onglet);
  const recue = await extension.evaluate(() => ({ config: window.configAacRecue, echantillons: window.echantillonsAac }));
  assert.deepEqual({ ...recue.config, aac: undefined }, { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 1, bitrate: 64000, aac: undefined });
  assert.ok(recue.echantillons >= 48000 && recue.echantillons < 52000, `${recue.echantillons} échantillons`);
  await panneau.getByRole('button', { name: 'Déposer le fichier converti' }).click();
  await cadre.locator('.champ.fichier', { hasText: 'Son de la narration' }).locator('audio').waitFor();
  const etat = await core();
  assert.equal(etat.fichiers[0].type, 'audio/mp4');
  const octets = await octetsDeposes(onglet, etat.fichiers[0].id);
  assert.equal(octets.subarray(4, 12).toString('latin1'), 'ftypM4A ');
  const r = sonde(octets, 'narration.m4a');
  if (r) assert.equal(r.streams[0].codec_name, 'aac');
  await cadre.getByRole('button', { name: 'Enregistrer' }).click();
  await cadre.getByText('Enregistré', { exact: true }).waitFor();
  assert.equal((await core()).projets[0].contenu.pages[0].narration.fichier, etat.fichiers[0].id);
  assert.deepEqual(erreurs, []);
});

test('joueur : couverture et crédits, reprise, Suite et Précédent, clavier, sommaire, fin, résultats anonymes', async () => {
  const contenu = histoire({ transition: { son: 'aucun', fichier: null, visuel: 'aucun' } });
  const { onglet, cadre, erreurs, core } = await ouvrir(navigateur, { largeur: 390, page: 'joueur', parcours: { titre: contenu.titre, contenu }, etatJoueur: { valeur: { page: 2 }, modifie: '2026-12-01T10:00:00Z' } });
  await cadre.getByRole('heading', { name: 'Le loup qui voulait voler', level: 1 }).waitFor();
  await cadre.getByText('À partir de 5 ans').waitFor();
  assert.deepEqual(await cadre.locator('.couverture .credits dd').allTextContents(), ['Classe de CM1', 'Léa', 'Tom', 'École Jules-Ferry', 'Contes']);
  await cadre.getByRole('button', { name: 'Reprendre à la page 2' }).waitFor();
  assert.deepEqual(await accessibilite(onglet), [], 'couverture');

  await cadre.getByRole('button', { name: 'Commencer la lecture' }).click();
  await cadre.locator('.nav-rang', { hasText: '1 / 3' }).waitFor();
  await cadre.getByRole('button', { name: 'Suite' }).click();
  await cadre.getByRole('heading', { name: 'Les oiseaux' }).waitFor();
  await onglet.keyboard.press('ArrowLeft');
  await cadre.locator('.nav-rang', { hasText: '1 / 3' }).waitFor();
  await onglet.keyboard.press('ArrowRight');
  await cadre.locator('.nav-rang', { hasText: '2 / 3' }).waitFor();
  assert.deepEqual(await accessibilite(onglet), [], 'page');

  // sommaire : fenêtre modale, page choisie
  await cadre.getByRole('button', { name: 'Sommaire' }).click();
  const sommaire = cadre.getByRole('dialog', { name: 'Sommaire' });
  await sommaire.waitFor();
  assert.equal(await sommaire.locator('[aria-current="page"]').textContent(), '2. Les oiseaux');
  assert.deepEqual(await accessibilite(onglet), [], 'sommaire');
  await sommaire.getByRole('button', { name: /^3\. Un jour/ }).click();
  await cadre.locator('.nav-rang', { hasText: '3 / 3' }).waitFor();
  assert.equal((await core()).etatJoueur.valeur.page, 3);

  await cadre.getByRole('button', { name: 'Fin' }).click();
  await cadre.getByRole('heading', { name: 'Fin' }).waitFor();
  await cadre.locator('.fin .credits').getByText('Classe de CM1').waitFor();
  const etat = await core();
  const dernier = etat.resultats.at(-1);
  assert.deepEqual(dernier, { score: 3, termine: true, details: { page: 4, total: 3, vues: 3 } });
  assert.ok(etat.resultats.every((r) => !('pseudo' in r)), 'résultats sans pseudo');
  assert.equal(etat.etatJoueur.valeur.page, 0, 'fin : reprise effacée');
  await cadre.getByRole('button', { name: 'Relire depuis le début' }).click();
  await cadre.locator('.nav-rang', { hasText: '1 / 3' }).waitFor();
  assert.deepEqual(erreurs, []);
});

test('joueur : barre de l\'hôte, narration automatique et lecture enchaînée, son et effet de transition', async () => {
  const contenu = histoire({ narrationAuto: true, enchainee: true, transition: { son: 'aucun', fichier: null, visuel: 'glissement' } });
  contenu.pages[0].narration = { fichier: NARRATION, transcription: 'Il était une fois un loup.' };
  contenu.pages[2].transition = { son: 'carillon', fichier: null, visuel: 'fondu' };
  const { onglet, cadre, erreurs, core } = await ouvrir(navigateur, { page: 'joueur', barre: true, parcours: { titre: contenu.titre, contenu }, medias: { [NARRATION]: wav(0.4) } });
  await cadre.getByRole('heading', { name: 'Le loup qui voulait voler', level: 1 }).waitFor();
  // barre de l'hôte : pas de bouton Sommaire dans la page
  assert.equal(await cadre.locator('.nav-sommaire').count(), 0);
  let barre = (await core()).barres.at(-1);
  assert.deepEqual(barre.actions.map((a) => [a.id, a.courante]), [['accueil', true], ['etapes', false]]);

  // narration de la page 1 lancée seule, puis page 2 à sa fin (effet de glissement)
  await cadre.getByRole('button', { name: 'Commencer la lecture' }).click();
  await cadre.locator('.nav-rang', { hasText: '1 / 3' }).waitFor();
  await cadre.locator('.ecran.effet-glissement').waitFor({ timeout: 4000 });
  await cadre.locator('.nav-rang', { hasText: '2 / 3' }).waitFor({ timeout: 4000 });
  barre = (await core()).barres.at(-1);
  assert.equal(barre.statut, '2/3');

  // sommaire ouvert par la barre, couverture par l'action « accueil »
  await onglet.evaluate(() => window.toucherAction('etapes'));
  await cadre.getByRole('dialog', { name: 'Sommaire' }).waitFor();
  assert.equal((await core()).barres.at(-1).actions[1].courante, true);
  await onglet.evaluate(() => window.toucherAction('etapes'));
  await cadre.getByRole('dialog').waitFor({ state: 'detached' });

  // page 3 : carillon (environ 1 s) puis fondu
  const debut = Date.now();
  await cadre.getByRole('button', { name: 'Suite' }).click();
  await cadre.locator('.ecran.effet-fondu').waitFor({ timeout: 4000 });
  assert.ok(Date.now() - debut >= 900, `page ouverte après le son (${Date.now() - debut} ms)`);
  await onglet.evaluate(() => window.toucherAction('accueil'));
  await cadre.getByRole('button', { name: 'Commencer la lecture' }).waitFor();
  assert.deepEqual(erreurs, []);
});

test('résultats : compteurs anonymes de l\'auteur, permission refusée', async () => {
  const contenu = histoire();
  const publie = { ...projet(contenu), publication: { code: 'ext-essai123', version: 1, publie: '2026-12-01T10:00:00Z' } };
  const r = (page, termine = false) => ({ pseudo: null, score: page, termine, details: { page, total: 3, vues: page }, date: '2026-12-02T10:00:00Z' });
  const { onglet, cadre, erreurs } = await ouvrir(navigateur, { page: 'edition', parametre: 'p1', projets: [publie] });
  await onglet.evaluate((liste) => { window.etatCore.resultatsAuteur = liste; }, [r(4, true), r(4, true), r(2), r(2), r(0)]);
  await cadre.getByRole('button', { name: 'Résultats', exact: true }).click();
  await cadre.locator('.tuile', { hasText: 'lectures commencées' }).getByText('5', { exact: true }).waitFor();
  assert.deepEqual(await cadre.locator('.tuile strong').allTextContents(), ['5', '2', '40 %', 'Page 2']);
  assert.deepEqual(await cadre.locator('.table-arrets tbody th').allTextContents(), ['Couverture', '2. Les oiseaux']);
  assert.deepEqual(await accessibilite(onglet), [], 'Résultats');
  await onglet.evaluate(() => { window.etatCore.permissionResultats = false; });
  await cadre.getByRole('button', { name: 'Couverture', exact: true }).click();
  await cadre.getByRole('button', { name: 'Résultats', exact: true }).click();
  await cadre.getByText('n\'a pas accordé à l\'extension la lecture des résultats').waitFor();
  assert.deepEqual(erreurs, []);
});

test('joueur : son que l\'appareil ne sait pas lire, message à la place du bouton', async () => {
  const contenu = histoire({ narrationAuto: false });
  contenu.pages[0].narration = { fichier: NARRATION, transcription: '' };
  const { cadre, erreurs } = await ouvrir(navigateur, { page: 'joueur', parcours: { titre: contenu.titre, contenu }, medias: { [NARRATION]: 'data:audio/webm;base64,AAAAAAAAAAAAAAAA' } });
  await cadre.getByRole('button', { name: 'Commencer la lecture' }).click();
  await cadre.getByText('Ce son ne peut pas être lu sur cet appareil.').waitFor();
  assert.equal(await cadre.getByRole('button', { name: 'Écouter la page' }).count(), 0);
  // le chargement échoué peut être signalé dans la console : ce n'est pas une erreur de l'extension
  assert.deepEqual(erreurs.filter((e) => !/Failed to load|MEDIA_ERR|ERR_FILE/.test(e)), []);
});

test('joueur : appareil réglé pour réduire les animations, aucun effet visuel', async () => {
  const contenu = histoire({ transition: { son: 'aucun', fichier: null, visuel: 'page' } });
  const { cadre, erreurs } = await ouvrir(navigateur, { page: 'joueur', reduireAnimations: true, parcours: { titre: contenu.titre, contenu } });
  await cadre.getByRole('button', { name: 'Commencer la lecture' }).click();
  await cadre.getByRole('button', { name: 'Suite' }).click();
  await cadre.locator('.nav-rang', { hasText: '2 / 3' }).waitFor();
  assert.equal(await cadre.locator('.ecran[class*="effet-"]').count(), 0);
  assert.deepEqual(erreurs, []);
});
