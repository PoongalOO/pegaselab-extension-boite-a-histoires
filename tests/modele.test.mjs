import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compiler } from './compiler.mjs';

const { modele: m, resultats: r } = await compiler('src/modele.ts', 'src/resultats.ts');
const IMAGE = '01JD0000000000000000000010';
const SON = '01JD0000000000000000000011';

function exemple() {
  const h = m.nouvelleHistoire('Le loup qui voulait voler');
  h.couverture = { fichier: IMAGE, alt: 'Un loup sur une colline' };
  h.credits.auteurs = ['Classe de CM1', 'Mme Martin'];
  h.credits.illustrateurs = ['Léa'];
  h.pages[0].blocs = [{ id: 'b1', type: 'texte', texte: 'Il était une fois un **loup**.\n\nIl rêvait de *voler*.' }];
  h.pages[0].narration = { fichier: SON, transcription: '' };
  const deux = m.nouvellePage();
  deux.titre = 'Le départ';
  h.pages.push(deux);
  return h;
}

test('nouvelle histoire : une page (image et texte), thème Éditorial, transition « page qui tourne », narration automatique', () => {
  const h = m.nouvelleHistoire('Essai');
  assert.equal(h.modele, 'boite-a-histoires/1');
  assert.equal(h.pages.length, 1);
  assert.deepEqual(h.pages[0].blocs.map((b) => b.type), ['image', 'texte']);
  assert.equal(h.interface.theme, 107);
  assert.deepEqual(h.lecture, { transition: { son: 'aucun', fichier: null, visuel: 'page' }, narrationAuto: true, enchainee: false });
  assert.equal(h.droits, false);
  assert.deepEqual(m.normaliser(JSON.parse(JSON.stringify(h))), h);
});

test('normalisation : champs inconnus retirés, fichiers non ULID refusés, valeurs hors liste ramenées, identifiants uniques', () => {
  const h = m.normaliser({
    titre: 'T'.repeat(500), intrus: 1,
    couverture: { fichier: 'https://ailleurs.test/x.png', alt: 'a' },
    credits: { auteurs: ['  A ', '', 3, 'B'], editeur: 'Éd.' },
    pages: [
      { id: 'x', mise: 'colonnes', blocs: [{ type: 'script', texte: 'non' }, { type: 'image', fichier: IMAGE, alt: 'chat' }], transition: { son: 'perso', visuel: 'tourbillon' } },
      { id: 'x', blocs: 'non' },
    ],
    interface: { theme: 3, taille: 'immense' },
    lecture: { transition: { son: 'carillon', visuel: 'fondu' }, narrationAuto: false, enchainee: true },
    droits: 'oui',
  });
  assert.equal(h.titre.length, 200);
  assert.equal('intrus' in h, false);
  assert.equal(h.couverture.fichier, null);
  assert.deepEqual(h.credits.auteurs, ['A', 'B']);
  assert.equal(h.pages[0].mise, 'flux');
  assert.deepEqual(h.pages[0].blocs.map((b) => b.type), ['image']);
  // son « perso » sans fichier : aucun son
  assert.deepEqual(h.pages[0].transition, { son: 'aucun', fichier: null, visuel: 'aucun' });
  assert.notEqual(h.pages[1].id, h.pages[0].id);
  assert.deepEqual(h.pages[1].blocs, []);
  assert.deepEqual(h.interface, { theme: 107, taille: 'normale' });
  assert.deepEqual(h.lecture, { transition: { son: 'carillon', fichier: null, visuel: 'fondu' }, narrationAuto: false, enchainee: true });
  assert.equal(h.droits, false);
  assert.deepEqual(m.normaliser(null).pages, []);
});

test('crédits, titres des pages, fichiers cités, transition de chaque page', () => {
  const h = exemple();
  assert.deepEqual(m.lignesCredits(h), [['Textes', 'Classe de CM1 et Mme Martin'], ['Illustrations', 'Léa']]);
  h.credits.voix = ['Tom', 'Zoé', 'Ali'];
  h.credits.editeur = 'École Jules-Ferry';
  h.credits.collection = 'CM1 2026';
  assert.deepEqual(m.lignesCredits(h).slice(2), [['Voix', 'Tom, Zoé et Ali'], ['Éditeur', 'École Jules-Ferry'], ['Collection', 'CM1 2026']]);
  assert.equal(m.titrePage(h.pages[0], 0), 'Il était une fois un loup. Il rêvait de voler.');
  assert.equal(m.titrePage(h.pages[1], 1), 'Le départ');
  assert.equal(m.titrePage(m.nouvellePage(), 4), 'Page 5');
  assert.deepEqual(m.fichiersCites(h).sort(), [IMAGE, SON]);
  const perso = '01JD0000000000000000000012';
  h.pages[1].transition = { son: 'perso', fichier: perso, visuel: 'fondu' };
  assert.ok(m.fichiersCites(h).includes(perso));
  assert.equal(m.transitionDe(h, h.pages[0]), h.lecture.transition);
  assert.equal(m.transitionDe(h, h.pages[1]).visuel, 'fondu');
});

test('médiathèque : usages de chaque fichier, remplacement partout dans l\'histoire', () => {
  const h = exemple();
  const perso = '01JD0000000000000000000012';
  h.lecture.transition = { son: 'perso', fichier: perso, visuel: 'page' };
  h.pages[1].blocs = [{ id: 'i', type: 'image', fichier: IMAGE, alt: '', legende: '' }, { id: 'a', type: 'audio', fichier: SON, titre: '', transcription: '' }];
  h.pages[1].transition = { son: 'perso', fichier: SON, visuel: 'aucun' };
  const u = m.usagesFichiers(h);
  assert.deepEqual(u.get(IMAGE), ['Couverture', 'Page 2 : image']);
  assert.deepEqual(u.get(SON), ['Page 1 : narration', 'Page 2 : son', 'Page 2 : transition']);
  assert.deepEqual(u.get(perso), ['Transition entre les pages']);
  // transition « aucun » : fichier gardé mais non utilisé
  h.lecture.transition.son = 'carillon';
  assert.equal(m.usagesFichiers(h).has(perso), false);
  const nouveau = '01JD0000000000000000000099';
  assert.equal(m.remplacerFichier(h, SON, nouveau), 3);
  assert.equal(m.usagesFichiers(h).has(SON), false);
  assert.deepEqual(m.usagesFichiers(h).get(nouveau), ['Page 1 : narration', 'Page 2 : son', 'Page 2 : transition']);
  assert.equal(m.remplacerFichier(h, SON, nouveau), 0);
});

test('publication : titre, au moins une page, droits ; conseils d\'accessibilité qui n\'empêchent pas de publier', () => {
  const h = exemple();
  assert.deepEqual(m.problemesPublication(h), ['Cochez « Je détiens les droits » dans la partie Publication.']);
  h.droits = true;
  assert.deepEqual(m.problemesPublication(h), []);
  h.titre = ' ';
  h.pages = [];
  assert.equal(m.problemesPublication(h).length, 2);
  const c = exemple();
  c.couverture.alt = '';
  c.pages[1].blocs = [{ id: 'i', type: 'image', fichier: IMAGE, alt: '', legende: '' }, { id: 'a', type: 'audio', fichier: SON, titre: '', transcription: '' }, { id: 'v', type: 'video', fichier: null, titre: '', transcription: '' }];
  assert.deepEqual(m.conseils(c), [
    'Décrivez l\'image de couverture (texte alternatif), pour les lecteurs d\'écran.',
    'Page 2 : décrivez l\'image (texte alternatif).',
    'Page 2 : ajoutez la transcription du son pour les personnes sourdes ou malentendantes.',
    'Page 2 : un bloc Vidéo n\'a pas de fichier.',
  ]);
});

test('paragraphes : **gras** et *italique*, paragraphes séparés par une ligne vide', () => {
  assert.deepEqual(m.paragraphes('Un **loup** et un *chat*.\n\nFin'), [
    [{ texte: 'Un ' }, { texte: 'loup', gras: true }, { texte: ' et un ' }, { texte: 'chat', italique: true }, { texte: '.' }],
    [{ texte: 'Fin' }],
  ]);
  assert.deepEqual(m.paragraphes('  \n\n  '), []);
});

test('résultats anonymes : lecture envoyée par le joueur, compteurs de l\'auteur', () => {
  assert.deepEqual(r.lecture(0, 5, new Set()), { score: 0, termine: false, details: { page: 0, total: 5, vues: 0 } });
  assert.deepEqual(r.lecture(6, 5, new Set([1, 2, 3, 4, 5])), { score: 5, termine: true, details: { page: 6, total: 5, vues: 5 } });
  const c = r.compter([
    { termine: true, details: { page: 6 } },
    { termine: false, details: { page: 2 } },
    { termine: false, details: { page: 2 } },
    { termine: false, details: { page: 0 } },
    { details: { page: 99 } },
  ], 5);
  assert.equal(c.commencees, 5);
  assert.equal(c.terminees, 1);
  assert.deepEqual(c.arrets, [1, 0, 2, 0, 0, 0]);
  assert.deepEqual(c.arretPrincipal, { page: 2, lectures: 2 });
  assert.equal(r.compter([], 3).arretPrincipal, null);
});

test('fréquentation : mois lisibles', () => {
  assert.equal(r.moisLisible('2026-12'), 'décembre 2026');
  assert.equal(r.moisLisible('2027-02'), 'février 2027');
  assert.equal(r.moisLisible('2026-13'), '2026-13');
  assert.equal(r.moisLisible('bientôt'), 'bientôt');
});

test('lecture automatique : durée d\'une page sans narration selon son texte, entre 8 et 30 s', () => {
  const page = (blocs, titre = '') => ({ ...m.nouvellePage(), titre, blocs });
  assert.equal(m.dureeAutomatique(page([])), 8000);
  // 12 mots (titre, texte, légende) : 4 s de lecture en plus ; la ponctuation seule ne compte pas
  const p = page([
    { ...m.nouveauBloc('texte'), texte: 'Le loup monte sur la colline — et regarde ;' },
    { ...m.nouveauBloc('image'), legende: 'Un loup' },
  ], 'La colline');
  assert.equal(m.dureeAutomatique(p), 8000 + 4000);
  const long = page([{ ...m.nouveauBloc('texte'), texte: 'mot '.repeat(500) }]);
  assert.equal(m.dureeAutomatique(long), 30000);
});
