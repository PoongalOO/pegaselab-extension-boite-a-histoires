import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { lancer, ORIGINE, ouvrir } from './faux-core.mjs';
import { compiler } from '../compiler.mjs';

const { modele: m } = await compiler('src/modele.ts');
const DONNEES = join(import.meta.dirname, '..', 'donnees');
const MP3 = readFileSync(join(DONNEES, 'la-440.mp3'));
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
  // QR code « Télécharger dans PégaseLab » (Pégase 1.65.0), image chargée et téléchargeable ; page des QR codes
  const qr = cadre.getByRole('img', { name: 'QR code de téléchargement de l\'histoire ext-essai123 dans PégaseLab' });
  await qr.waitFor();
  assert.ok(await qr.evaluate((img) => (img.complete ? img.naturalWidth > 0 : new Promise((r) => { img.onload = () => r(true); img.onerror = () => r(false); }))), 'image du QR code chargée');
  assert.equal(await cadre.getByRole('link', { name: 'Télécharger l\'image (SVG)' }).getAttribute('href'), `${ORIGINE}/lecteur/api/qrcode/ext-essai123?telecharger=1`);
  await cadre.getByRole('button', { name: 'Imprimer ses QR codes' }).click();
  await onglet.waitForFunction(() => window.etatCore.liens.length === 1);
  assert.deepEqual(await onglet.evaluate(() => window.etatCore.liens), ['http://pegase.test/extensions/parcours/ext-essai123/codes']);
  // page des tags NFC (Pégase 1.70.0), bouton sous « Imprimer ses QR codes »
  const boites = await cadre.locator('#imprimer-qr-codes, #ecrire-tags-nfc').evaluateAll((b) => b.map((x) => x.getBoundingClientRect().top));
  assert.ok(boites[1] > boites[0], 'bouton des tags NFC sous celui des QR codes');
  await cadre.getByRole('button', { name: 'Écrire les tags NFC' }).click();
  await onglet.waitForFunction(() => window.etatCore.liens.length === 2);
  assert.equal(await onglet.evaluate(() => window.etatCore.liens[1]), 'http://pegase.test/extensions/parcours/ext-essai123/nfc');
  await cadre.getByRole('heading', { name: 'Intégration web' }).waitFor();
  await cadre.getByText('l\'histoire peut être intégrée dans un site').waitFor();
  assert.deepEqual(await accessibilite(onglet), [], 'Publication');
  assert.deepEqual(erreurs, []);
});

/**
 * Ouvre la page 1 et choisit un son pour sa narration ; conversion : choix fait dans la fenêtre de conversion de Pégase,
 * simulée par le faux Core (« origine », « allege » ou « annuler »)
 */
async function choisirNarration(conversion) {
  const essai = await ouvrir(navigateur, { page: 'edition', parametre: 'p1', projets: [projet(histoire())] });
  await essai.onglet.evaluate((c) => { window.etatCore.conversion = c; }, conversion);
  await essai.cadre.locator('.menu-page').first().click();
  await essai.cadre.getByRole('heading', { name: 'Page 1' }).waitFor();
  await essai.cadre.locator('.champ.fichier', { hasText: 'Son de la narration' }).locator('input[type=file]').setInputFiles({ name: 'la-440.mp3', mimeType: 'audio/mpeg', buffer: MP3 });
  return essai;
}

test('son de la narration : déposé avec l\'option alleger, son allégé par Pégase gardé dans l\'histoire, mise en garde Opus', async () => {
  const { cadre, erreurs, core } = await choisirNarration('allege');
  const lecteur = cadre.locator('.champ.fichier', { hasText: 'Son de la narration' }).locator('audio');
  await lecteur.waitFor();
  const etat = await core();
  assert.deepEqual(etat.alleges, ['la-440.mp3']);
  assert.equal(etat.fichiers.length, 1);
  assert.equal(etat.fichiers[0].type, 'audio/webm');
  assert.equal(etat.fichiers[0].nom, 'la-440.webm');
  await cadre.getByRole('button', { name: 'Enregistrer' }).click();
  await cadre.getByText('Enregistré', { exact: true }).waitFor();
  assert.equal((await core()).projets[0].contenu.pages[0].narration.fichier, etat.fichiers[0].id);
  // mise en garde à la publication
  await cadre.getByRole('button', { name: 'Publication', exact: true }).click();
  await cadre.getByText('Un son est au format Opus (.webm)').waitFor();
  assert.deepEqual(erreurs, []);
});

test('vidéo d\'un bloc : plus de 15 Mo acceptée ici, déposée avec l\'option alleger, vidéo allégée par Pégase gardée', async () => {
  const contenu = histoire();
  contenu.pages[0].blocs.push({ id: 'v0', type: 'video', fichier: null, titre: '', transcription: '' });
  const { onglet, cadre, erreurs, core } = await ouvrir(navigateur, { page: 'edition', parametre: 'p1', projets: [projet(contenu)] });
  await onglet.evaluate(() => { window.etatCore.conversion = 'allege'; });
  await cadre.locator('.menu-page').first().click();
  await cadre.getByRole('heading', { name: 'Page 1' }).waitFor();
  const champ = cadre.locator('.champ.fichier', { hasText: 'Vidéo' });
  assert.match(await champ.locator('input[type=file]').getAttribute('accept'), /\.mov/);
  await champ.locator('input[type=file]').setInputFiles({ name: 'IMG_0042.MOV', mimeType: 'video/quicktime', buffer: Buffer.alloc(16 * 1024 * 1024, 1) });
  await champ.locator('video').waitFor();
  const etat = await core();
  assert.deepEqual(etat.alleges, ['IMG_0042.MOV']);
  assert.equal(etat.fichiers[0].type, 'video/mp4');
  assert.equal(etat.fichiers[0].nom, 'IMG_0042.mp4');
  assert.equal(etat.fichiers[0].taille, 2 * 1024 * 1024);
  assert.equal(await champ.locator('.alerte').count(), 0);
  await cadre.getByRole('button', { name: 'Enregistrer' }).click();
  await cadre.getByText('Enregistré', { exact: true }).waitFor();
  assert.equal((await core()).projets[0].contenu.pages[0].blocs[1].fichier, etat.fichiers[0].id);
  assert.deepEqual(erreurs, []);
});

test('son de la narration : conversion abandonnée, rien de déposé ni signalé ; original gardé ensuite', async () => {
  const { onglet, cadre, erreurs, core } = await choisirNarration('annuler');
  const champ = cadre.locator('.champ.fichier', { hasText: 'Son de la narration' });
  await onglet.waitForFunction(() => window.etatCore.alleges.length === 1);
  await champ.locator('.sortie-fichier:empty').waitFor({ state: 'attached' });
  assert.equal(await champ.locator('audio').count(), 0);
  assert.equal(await champ.locator('.alerte').count(), 0);
  assert.equal((await core()).fichiers.length, 0);
  // même fichier choisi de nouveau, original gardé dans la fenêtre
  await onglet.evaluate(() => { window.etatCore.conversion = 'origine'; });
  await champ.locator('input[type=file]').setInputFiles({ name: 'la-440.mp3', mimeType: 'audio/mpeg', buffer: MP3 });
  await champ.locator('audio').waitFor();
  const etat = await core();
  assert.equal(etat.fichiers[0].type, 'audio/mpeg');
  assert.equal(etat.fichiers[0].taille, MP3.length);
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
  // page atteinte écrite par le pont (message asynchrone), après l'affichage de la page
  await onglet.waitForFunction(() => window.etatCore.etatJoueur?.valeur?.page === 3, null, { timeout: 5000 })
    .catch(async () => assert.fail(`page gardée : ${JSON.stringify((await core()).etatJoueur)}`));

  await cadre.getByRole('button', { name: 'Fin' }).click();
  await cadre.getByRole('heading', { name: 'Fin' }).waitFor();
  await cadre.locator('.fin .credits').getByText('Classe de CM1').waitFor();
  // résultat de la fin et reprise effacée : messages du pont traités après l'affichage de la fin
  await onglet.waitForFunction(() => window.etatCore.resultats.at(-1)?.termine === true && window.etatCore.etatJoueur?.valeur?.page === 0, null, { timeout: 5000 })
    .catch(() => null);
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

test('joueur : lecture automatique (carte NFC) : première page sans couverture ni reprise, narration puis pages minutées, arrêt à la fin', async () => {
  // réglages de l'auteur sans narration automatique ni lecture enchaînée : la lecture automatique les impose
  const contenu = histoire({ narrationAuto: false, enchainee: false, transition: { son: 'aucun', fichier: null, visuel: 'aucun' } });
  contenu.pages[0].narration = { fichier: NARRATION, transcription: 'Il était une fois un loup.' };
  const { onglet, cadre, erreurs } = await ouvrir(navigateur, {
    page: 'joueur', lectureAutomatique: true, horloge: true, parcours: { titre: contenu.titre, contenu },
    etatJoueur: { valeur: { page: 3 }, modifie: '2026-12-01T10:00:00Z' }, medias: { [NARRATION]: wav(0.4) },
  });
  // page 1 tout de suite, sans « Commencer la lecture » ni reprise à la page 3
  await cadre.locator('.nav-rang', { hasText: '1 / 3' }).waitFor();
  // narration jouée seule, page 2 à sa fin
  await cadre.locator('.nav-rang', { hasText: '2 / 3' }).waitFor({ timeout: 5000 });
  // page 2 sans narration : 8 s plus le temps de lire son texte (« Les oiseaux », « Il regardait les oiseaux. » : 6 mots, 2 s)
  await onglet.clock.runFor(9000);
  assert.equal(await cadre.locator('.nav-rang').textContent(), '2 / 3');
  await onglet.clock.runFor(1200);
  await cadre.locator('.nav-rang', { hasText: '3 / 3' }).waitFor();
  await onglet.clock.runFor(31000);
  await cadre.getByRole('heading', { name: 'Fin', level: 1 }).waitFor();
  // arrêt sur la page de fin
  await onglet.clock.runFor(31000);
  await cadre.getByRole('heading', { name: 'Fin', level: 1 }).waitFor();
  assert.deepEqual(erreurs, []);
});

/** Fichier du compte dans le faux Core (taille annoncée facultative, pour un fichier lourd) */
async function ajouterFichier(onglet, { id, type, nom, contenu, taille, nature }) {
  await onglet.evaluate(({ id, type, nom, contenu, taille, nature }) => {
    (window.blobsCore ??= {})[id] = new Blob([new Uint8Array(contenu)], { type });
    window.etatCore.fichiers.push({ id, type, nature, nom, taille: taille ?? contenu.length, cree: '2026-12-01T10:00:00Z', ...(nature === 'image' ? { largeur: 1600, hauteur: 900 } : {}) });
  }, { id, type, nom, contenu: [...contenu], taille, nature });
}

test('médiathèque : poids, espace du compte, usages, son allégé et remplacé, suppression, autres histoires, dépôt multiple', async () => {
  const SON = '01JD0000000000000000000005';
  const AUTRE = '01JD0000000000000000000006';
  const LIBRE = '01JD0000000000000000000007';
  const contenu = histoire();
  contenu.pages[0].narration = { fichier: SON, transcription: '' };
  const autre = m.nouvelleHistoire('Autre histoire');
  autre.couverture = { fichier: AUTRE, alt: 'x' };
  const { onglet, cadre, erreurs, core } = await ouvrir(navigateur, { page: 'edition', parametre: 'p1', projets: [projet(contenu), projet(autre, 'p2')] });
  await ajouterFichier(onglet, { id: IMAGE, type: 'image/png', nature: 'image', nom: null, contenu: PNG, taille: 6_000_000 });
  await ajouterFichier(onglet, { id: SON, type: 'audio/mpeg', nature: 'audio', nom: 'la-440.mp3', contenu: MP3 });
  await ajouterFichier(onglet, { id: AUTRE, type: 'image/png', nature: 'image', nom: null, contenu: PNG });
  await ajouterFichier(onglet, { id: LIBRE, type: 'image/jpeg', nature: 'image', nom: null, contenu: PNG });
  await cadre.getByRole('button', { name: 'Médiathèque', exact: true }).click();
  await cadre.getByRole('heading', { name: 'Poids de l\'histoire' }).waitFor();
  await cadre.getByText('téléchargés par les lecteurs, en 2 fichiers.').waitFor();
  assert.equal(await cadre.locator('.total .valeur').textContent(), '6 Mo');
  assert.deepEqual(await cadre.locator('.table-poids tbody tr').allInnerTexts(), ['Images\t1\t6 Mo\t99,7 %', 'Sons\t1\t17 Ko\t0,3 %']);
  await cadre.getByText('0 o utilisés sur 105 Mo').waitFor();
  // fichiers du plus lourd au plus léger, où ils servent ; un fichier lourd signalé
  const lignes = cadre.locator('.table-fichiers tbody tr');
  assert.equal(await lignes.count(), 2);
  assert.match(await lignes.nth(0).locator('.nom-fichier').innerText(), /lourd\s+Couverture/i);
  assert.match(await lignes.nth(1).locator('.nom-fichier').innerText(), /^la-440\.mp3\s+Page 1 : narration$/);
  assert.equal(await lignes.nth(1).locator('td').nth(2).textContent(), 'Son (MP3)');
  await cadre.getByText('Un fichier pèse plus de').waitFor();
  assert.equal(await cadre.getByRole('button', { name: 'Supprimer : la-440.mp3' }).isDisabled(), true, 'fichier utilisé');
  assert.deepEqual(await accessibilite(onglet), [], 'médiathèque');

  // Alléger, original gardé dans la fenêtre de Pégase : son redéposé puis supprimé, rien ne change
  const nombreFichiers = (await core()).fichiers.length;
  await cadre.getByRole('button', { name: 'Alléger : la-440.mp3' }).click();
  await cadre.getByText('« la-440.mp3 » gardé tel quel.').waitFor();
  assert.equal((await core()).fichiers.length, nombreFichiers);
  // son allégé par Pégase, remplacé dans l'histoire
  await onglet.evaluate(() => { window.etatCore.conversion = 'allege'; });
  await cadre.getByRole('button', { name: 'Alléger : la-440.mp3' }).click();
  await cadre.getByText(/^Son allégé : [3-6] Ko au lieu de 17 Ko, remplacé dans un endroit de l'histoire\./).waitFor();
  assert.deepEqual((await core()).alleges, ['la-440.mp3', 'la-440.mp3']);
  const converti = (await core()).fichiers.find((f) => f.type === 'audio/webm');
  assert.match(await cadre.locator('.table-fichiers tbody tr', { hasText: 'la-440.mp3' }).innerText(), /Pas encore utilisé/);
  await cadre.getByRole('button', { name: 'Enregistrer' }).click();
  await cadre.getByText('Enregistré', { exact: true }).waitFor();
  assert.equal((await core()).projets[0].contenu.pages[0].narration.fichier, converti.id);

  // l'ancien son, inutilisé, se supprime
  await cadre.getByRole('button', { name: 'Supprimer : la-440.mp3' }).click();
  await cadre.getByText('Il ne sert à aucune autre de vos histoires.').waitFor();
  await cadre.getByRole('button', { name: 'Supprimer le fichier' }).click();
  await cadre.getByText('la-440.mp3 : supprimé.').waitFor();
  assert.equal((await core()).fichiers.some((f) => f.id === SON), false);

  // fichiers des autres histoires : ajout, suppression signalée, retrait
  await cadre.getByText('Ajouter un fichier de mes autres histoires (2)').click();
  const ajout = cadre.locator('.fichiers-autres li').filter({ hasText: 'Image (PNG, 1600×900)' });
  await ajout.getByRole('button', { name: /^Ajouter à l'histoire/ }).click();
  await cadre.getByText(/: ajouté à l'histoire\.$/).waitFor();
  const ligneAutre = cadre.locator('.table-fichiers tbody tr', { hasText: 'Pas encore utilisé' }).filter({ hasText: 'PNG' });
  await ligneAutre.getByRole('button', { name: /^Supprimer/ }).click();
  await cadre.getByText('Attention : ce fichier sert aussi à l\'histoire « Autre histoire », où il disparaîtra.').waitFor();
  await cadre.getByRole('button', { name: 'Annuler' }).click();
  await ligneAutre.getByRole('button', { name: /^Retirer/ }).click();
  await cadre.getByText('Ajouter un fichier de mes autres histoires (2)').waitFor();

  // dépôt de plusieurs fichiers : conversion proposée par Pégase pour le son et la vidéo (plus de 15 Mo, non refusée
  // ici), original gardé ici
  await onglet.evaluate(() => { window.etatCore.conversion = 'origine'; });
  await cadre.locator('#mediatheque-depot').setInputFiles([
    { name: 'dessin.png', mimeType: 'image/png', buffer: PNG },
    { name: 'chant.mp3', mimeType: 'audio/mpeg', buffer: MP3 },
    { name: 'balade.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(16 * 1024 * 1024, 1) },
  ]);
  await cadre.getByText('3 fichiers déposés.').waitFor();
  assert.deepEqual((await core()).alleges, ['la-440.mp3', 'la-440.mp3', 'chant.mp3', 'balade.mp4']);
  // fichiers rattachés à l'histoire (stockage privé, écrit après chaque changement) : le son converti et les trois dépôts
  await onglet.waitForTimeout(500);
  console.log('IDS', JSON.stringify((await core()).stockage.medias), JSON.stringify((await core()).fichiers.map((f) => [f.id, f.type, f.nom])));
  await onglet.waitForFunction(() => window.etatCore.stockage.medias?.p1?.valeur.ids.length === 4, null, { timeout: 3000 });
  const ids = (await core()).stockage.medias.p1.valeur.ids;
  assert.equal(ids.includes(SON) || ids.includes(AUTRE), false);
  await cadre.getByLabel('Partie', { exact: true }).selectOption('audio');
  assert.deepEqual(await cadre.locator('.table-fichiers tbody tr .nom').allTextContents(), ['chant.mp3', 'la-440.webm']);
  assert.deepEqual(await accessibilite(onglet), [], 'médiathèque après les actions');
  assert.deepEqual(erreurs, []);
});

test('résultats : fréquentation par mois, compteurs anonymes de l\'auteur, permission refusée, Pégase ancien', async () => {
  const contenu = histoire();
  const publie = { ...projet(contenu), publication: { code: 'ext-essai123', version: 1, publie: '2026-12-01T10:00:00Z' } };
  const r = (page, termine = false) => ({ pseudo: null, score: page, termine, details: { page, total: 3, vues: page }, date: '2026-12-02T10:00:00Z' });
  const { onglet, cadre, erreurs } = await ouvrir(navigateur, { page: 'edition', parametre: 'p1', projets: [publie] });
  await onglet.evaluate((liste) => { window.etatCore.resultatsAuteur = liste; }, [r(4, true), r(4, true), r(2), r(2), r(0)]);
  await onglet.evaluate(() => {
    window.etatCore.frequentation = {
      telechargements: 4, lancements: 1250, integrations: 3,
      mois: [
        { mois: '2026-10', telechargements: 1, lancements: 50, integrations: 0 },
        { mois: '2026-11', telechargements: 0, lancements: 0, integrations: 0 },
        { mois: '2026-12', telechargements: 3, lancements: 1200, integrations: 3 },
      ],
    };
  });
  const ouvrirResultats = async () => {
    await cadre.getByRole('button', { name: 'Couverture', exact: true }).click();
    await cadre.getByRole('button', { name: 'Résultats', exact: true }).click();
  };
  await cadre.getByRole('button', { name: 'Résultats', exact: true }).click();
  await cadre.locator('.tuile', { hasText: 'lectures commencées' }).getByText('5', { exact: true }).waitFor();
  const espaces = (t) => t.replace(/\s/g, ' ');
  assert.deepEqual((await cadre.locator('.tuile').allTextContents()).map(espaces), [
    '4Téléchargements dans PégaseLab', '1 250Lancements', '3Parties depuis d’autres sites',
    '5lectures commencées', '2histoires lues jusqu\'au bout', '40 %de lectures terminées', 'Page 2arrêt le plus fréquent',
  ]);
  assert.deepEqual(await cadre.getByRole('heading', { level: 2 }).allTextContents(), ['Fréquentation', 'Lectures']);
  const mois = await cadre.getByRole('table', { name: 'Fréquentation par mois' }).locator('tbody tr').allTextContents();
  assert.deepEqual(mois.map(espaces), ['décembre 202631 2003', 'novembre 2026000', 'octobre 20261500']);
  assert.deepEqual(await cadre.locator('.table-arrets tbody th').allTextContents(), ['Couverture', '2. Les oiseaux']);
  assert.deepEqual(await accessibilite(onglet), [], 'Résultats');

  // sans la permission resultats:lire, la fréquentation reste affichée
  await onglet.evaluate(() => { window.etatCore.permissionResultats = false; });
  await ouvrirResultats();
  await cadre.getByText('n\'a pas accordé à l\'extension la lecture des résultats').waitFor();
  await cadre.getByRole('table', { name: 'Fréquentation par mois' }).waitFor();
  assert.deepEqual(await accessibilite(onglet), [], 'Résultats sans permission');

  // Pégase plus ancien que 1.71.0 : fréquentation expliquée, compteurs affichés
  await onglet.evaluate(() => { window.etatCore.permissionResultats = true; window.etatCore.frequentation = null; });
  await ouvrirResultats();
  await cadre.getByText('Les téléchargements et les lancements s’affichent avec Pégase 1.71.0 ou plus récent.').waitFor();
  await cadre.locator('.tuile', { hasText: 'lectures commencées' }).getByText('5', { exact: true }).waitFor();
  assert.equal(await cadre.getByRole('table', { name: 'Fréquentation par mois' }).count(), 0);

  // histoire jamais téléchargée ni lancée
  await onglet.evaluate(() => { window.etatCore.frequentation = { telechargements: 0, lancements: 0, integrations: 0, mois: [] }; });
  await ouvrirResultats();
  await cadre.getByText('Personne n’a encore téléchargé ni lancé cette histoire.').waitFor();
  assert.deepEqual(await accessibilite(onglet), [], 'Résultats sans fréquentation');
  assert.deepEqual(erreurs, []);
});

test('résultats : histoire non publiée, sans fréquentation', async () => {
  const { cadre, erreurs } = await ouvrir(navigateur, { page: 'edition', parametre: 'p1', projets: [projet(histoire())] });
  await cadre.getByRole('button', { name: 'Résultats', exact: true }).click();
  await cadre.getByText('Publiez l\'histoire : les compteurs apparaîtront ici').waitFor();
  assert.equal(await cadre.getByRole('heading', { name: 'Fréquentation' }).count(), 0);
  assert.deepEqual(erreurs, []);
});

test('joueur : son que l\'appareil ne sait pas lire, message dans la page, bouton de narration désactivé', async () => {
  const contenu = histoire({ narrationAuto: false });
  contenu.pages[0].narration = { fichier: NARRATION, transcription: '' };
  const { cadre, erreurs } = await ouvrir(navigateur, { page: 'joueur', parcours: { titre: contenu.titre, contenu }, medias: { [NARRATION]: 'data:audio/webm;base64,AAAAAAAAAAAAAAAA' } });
  await cadre.getByRole('button', { name: 'Commencer la lecture' }).click();
  await cadre.getByText('Ce son ne peut pas être lu sur cet appareil.').waitFor();
  const bouton = cadre.getByRole('button', { name: 'Écouter la page' });
  assert.equal(await bouton.isDisabled(), true);
  assert.equal(await bouton.getAttribute('title'), 'Narration illisible sur cet appareil');
  // le chargement échoué peut être signalé dans la console : ce n'est pas une erreur de l'extension
  assert.deepEqual(erreurs.filter((e) => !/Failed to load|MEDIA_ERR|ERR_FILE/.test(e)), []);
});

test('joueur : bouton de narration au même endroit sur chaque page, progression du son en cours, résultat de la fin renvoyé après un refus pour débit', async () => {
  const SON = '01JD0000000000000000000009';
  const contenu = histoire({ narrationAuto: false, transition: { son: 'aucun', fichier: null, visuel: 'aucun' } });
  // page 1 : long titre et narration ; page 2 : sans narration, avec un bloc son ; page 3 : image en pleine page et narration
  contenu.pages[0].titre = 'Un très long titre de page, qui passe sur plusieurs lignes sur un téléphone';
  contenu.pages[0].narration = { fichier: NARRATION, transcription: 'Il était une fois un loup.' };
  contenu.pages[1].blocs.push({ id: 'a1', type: 'audio', fichier: SON, titre: '', transcription: '' });
  contenu.pages[2].mise = 'illustration';
  contenu.pages[2].blocs.unshift({ id: 'i1', type: 'image', fichier: IMAGE, alt: 'Le ciel', legende: '' });
  contenu.pages[2].narration = { fichier: NARRATION, transcription: '' };
  const { onglet, cadre, erreurs, core } = await ouvrir(navigateur, { largeur: 390, page: 'joueur', parcours: { titre: contenu.titre, contenu }, medias: { [NARRATION]: wav(1.5), [SON]: wav(1) } });
  await cadre.getByRole('button', { name: 'Commencer la lecture' }).click();
  await cadre.locator('.nav-rang', { hasText: '1 / 3' }).waitFor();
  const bouton = cadre.locator('.nav-narration');
  const nav = cadre.locator('.navigation-livre');
  /** place du bouton dans la barre du bas (la barre suit le bas de la page, comme Précédent et Suite) */
  const place = async () => {
    const [b, n] = [await bouton.boundingBox(), await nav.boundingBox()];
    return { x: Math.round(b.x), haut: Math.round(b.y - n.y), largeur: Math.round(b.width), hauteur: Math.round(b.height) };
  };
  const reference = await place();
  assert.equal(await bouton.isDisabled(), false);
  assert.equal(await cadre.locator('.progression-media').getAttribute('aria-hidden'), 'true', 'rien en cours');

  // lecture : libellé et icône changent, pas la place ni la largeur ; progression de la narration
  await cadre.getByRole('button', { name: 'Écouter la page' }).click();
  await cadre.getByRole('button', { name: 'Arrêter la lecture' }).waitFor();
  assert.deepEqual(await place(), reference, 'pendant la lecture');
  const barre = cadre.getByRole('progressbar', { name: 'Narration de la page' });
  await barre.waitFor();
  assert.match(await barre.getAttribute('aria-valuetext'), /^0:0[01] sur 0:01$/);
  assert.deepEqual(await accessibilite(onglet), [], 'narration en cours');
  await cadre.getByRole('button', { name: 'Arrêter la lecture' }).click();
  await cadre.getByRole('progressbar', { name: 'Narration de la page (en pause)' }).waitFor();

  // page 2 : pas de narration, bouton désactivé au même endroit ; progression du bloc son lancé
  await cadre.getByRole('button', { name: 'Suite', exact: true }).click();
  await cadre.locator('.nav-rang', { hasText: '2 / 3' }).waitFor();
  assert.equal(await bouton.isDisabled(), true);
  assert.equal(await bouton.getAttribute('title'), 'Pas de narration sur cette page');
  assert.deepEqual(await place(), reference, 'page sans narration');
  assert.equal(await cadre.locator('.progression-media').getAttribute('aria-hidden'), 'true', 'narration de la page quittée');
  await cadre.locator('.bloc-audio audio').evaluate((a) => a.play());
  await cadre.getByRole('progressbar', { name: 'Son' }).waitFor();
  // fin du son : barre retirée
  await cadre.locator('.progression-media:not(.active)').waitFor({ timeout: 4000 });

  // page 3 : image en pleine page, bouton toujours au même endroit
  await cadre.getByRole('button', { name: 'Suite', exact: true }).click();
  await cadre.locator('.nav-rang', { hasText: '3 / 3' }).waitFor();
  assert.equal(await bouton.isDisabled(), false);
  assert.deepEqual(await place(), reference, 'page en mise « illustration »');

  // fin : deux refus pour trop de requêtes, résultat renvoyé une seconde plus tard
  await onglet.evaluate(() => { window.etatCore.refusDebit = 2; });
  await cadre.getByRole('button', { name: 'Fin', exact: true }).click();
  await onglet.waitForFunction(() => window.etatCore.resultats.at(-1)?.termine === true, null, { timeout: 5000 });
  const etat = await core();
  assert.equal(etat.refusesDebit, 2);
  assert.deepEqual(etat.resultats.at(-1), { score: 3, termine: true, details: { page: 4, total: 3, vues: 3 } });
  assert.deepEqual(erreurs, []);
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
