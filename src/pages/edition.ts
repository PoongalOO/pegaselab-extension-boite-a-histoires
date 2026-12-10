import { ErreurPegase, type Projet, type Publication } from '@pegase/extension-sdk';
import { convertir, dureeSon, encodagePossible } from '../audio/conversion.js';
import {
  dureeLisible, ecart, formatSon, MEDIA_MAXIMUM, NOM_FORMAT, poidsEstime, poidsLisible, REGLAGES, reglages, type FormatConversion, type ReglageSon,
} from '../audio/poids.js';
import {
  bouton, boutonIcone, boutonSupprimer, champListe, champTexte, champZone, demarrer, el, expliquer, icone, noeuds, p, principal,
} from '../commun.js';
import { blocIntegration } from '../integration.js';
import { afficherLivre, type Livre } from '../livre.js';
import {
  conseils, fichiersCites, LIMITES, MISES, nouveauBloc, nouvellePage, normaliser, problemesPublication, SONS, TAILLES, THEMES, titrePage,
  VISUELS, type Bloc, type Histoire, type Page, type Transition, type TypeBloc,
} from '../modele.js';
import { compter } from '../resultats.js';
import { deverrouillerAudio, jouerSon } from '../transitions.js';

/**
 * Édition d'une histoire (paramètre d'adresse : identifiant du projet, suivi de « _apercu » pour ouvrir l'aperçu).
 * Organisation de l'éditeur de l'ExpressLab : bandeau (code et version, Mes histoires, Enregistrer, Publier, Aide), menu
 * à gauche (Couverture, Crédits, Interface, Lecture, Aperçu, Publication, Résultats, puis les pages : ajout par +, ordre
 * par glisser-déposer, corbeille), partie de droite pour la partie choisie.
 */
const contexte = await demarrer({ hauteur: false });
const zone = principal();
const [idProjet, partieDemandee] = String(contexte.parametre ?? '').split('_');

let projet: Projet<Histoire>;
try {
  projet = await p.projets.lire<Histoire>(idProjet);
} catch (erreur) {
  zone.replaceChildren(el('h1', { texte: 'Édition d\'une histoire' }), el('p', { class: 'alerte', texte: expliquer(erreur) }),
    bouton('Retour à mes histoires', () => p.naviguer('histoires'), 'secondaire'));
  throw erreur;
}
const h = normaliser(projet.contenu);
if (!h.titre) h.titre = projet.titre;
p.titre(`Boîte à histoires : ${projet.titre}`);

const PARTIES = [
  ['couverture', 'Couverture', 'couverture'], ['credits', 'Crédits', 'personnes'], ['interface', 'Interface', 'palette'],
  ['lecture', 'Lecture et transitions', 'son'], ['apercu', 'Aperçu', 'oeil'], ['publication', 'Publication', 'publier'],
  ['resultats', 'Résultats', 'statistiques'],
] as const;
type Onglet = typeof PARTIES[number][0] | 'page' | 'aide';
let onglet: Onglet = partieDemandee === 'apercu' ? 'apercu' : 'couverture';
let pageChoisie: string | null = null;
let livre: Livre | null = null;
let modifie = false;
let enregistrement: Promise<void> | null = null;
const etat = el('span', { class: 'discret', role: 'status' });

function changer(): void {
  modifie = true;
  etat.textContent = 'Modifications non enregistrées';
  boutonEnregistrer.disabled = false;
}

async function enregistrer(): Promise<boolean> {
  if (enregistrement) await enregistrement;
  let reussi = false;
  enregistrement = (async () => {
    etat.textContent = 'Enregistrement…';
    try {
      const titre = h.titre.trim() || projet.titre;
      projet = await p.projets.modifier<Histoire>(projet.id, { titre, contenu: h, version: projet.version });
      modifie = false;
      boutonEnregistrer.disabled = true;
      etat.textContent = 'Enregistré';
      editeurTitre.textContent = projet.titre;
      reussi = true;
    } catch (erreur) {
      etat.textContent = expliquer(erreur);
      if (erreur instanceof ErreurPegase && erreur.code === 'quota_depasse') p.message('alerte', erreur.message);
    }
  })();
  await enregistrement;
  enregistrement = null;
  return reussi;
}

const boutonEnregistrer = bouton('Enregistrer', () => { enregistrer(); }, 'secondaire', undefined, 'enregistrer');
boutonEnregistrer.disabled = true;
// enregistrement automatique, quelques secondes après la dernière modification
setInterval(() => { if (modifie && !enregistrement) enregistrer(); }, 8000);

const contenu = el('div', { class: 'partie', id: 'partie', tabindex: '-1', role: 'region', 'aria-label': 'Partie de l\'histoire' });
const menu = el('nav', { class: 'menu-creation', 'aria-label': 'Menu de création de l\'histoire' });

function aller(cible: Onglet, page: string | null = null): void {
  onglet = cible;
  pageChoisie = page;
  afficherMenu();
  afficherOnglet();
  contenu.scrollTop = 0;
  contenu.focus({ preventScroll: true });
  menu.classList.remove('ouvert');
}

function ajouterPage(apres?: number): void {
  if (h.pages.length >= LIMITES.pages) {
    p.message('alerte', `${LIMITES.pages} pages au plus.`);
    return;
  }
  const pg = nouvellePage();
  h.pages.splice(apres === undefined ? h.pages.length : apres + 1, 0, pg);
  changer();
  aller('page', pg.id);
}

function deplacerPage(id: string, rang: number): void {
  const depart = h.pages.findIndex((pg) => pg.id === id);
  if (depart < 0) return;
  const [pg] = h.pages.splice(depart, 1);
  h.pages.splice(Math.max(0, Math.min(h.pages.length, rang)), 0, pg);
  changer();
  afficherMenu();
  if (onglet === 'page') afficherOnglet();
}

/* Menu : parties, puis les pages */

let glisse: string | null = null;
function afficherMenu(): void {
  const entree = (cible: Onglet, libelle: string, nomIcone: string) => {
    const actif = onglet === cible;
    const b = bouton(libelle, () => aller(cible), actif ? 'menu-entree actif' : 'menu-entree', undefined, nomIcone);
    if (actif) b.setAttribute('aria-current', 'page');
    return el('li', {}, b);
  };
  const pages = el('ol', { class: 'menu-pages', 'aria-label': 'Pages de l\'histoire' }, ...h.pages.map((pg, rang) => {
    const actif = onglet === 'page' && pageChoisie === pg.id;
    const b = el('button', { type: 'button', class: `menu-page${actif ? ' actif' : ''}`, title: titrePage(pg, rang, 200) },
      el('span', { class: 'menu-rang', texte: String(rang + 1) }),
      el('span', { class: 'menu-titre', texte: titrePage(pg, rang, 50) }));
    if (actif) b.setAttribute('aria-current', 'page');
    b.addEventListener('click', () => aller('page', pg.id));
    const li = el('li', { draggable: 'true', class: 'menu-element', 'data-id': pg.id },
      el('span', { class: 'poignee', 'aria-hidden': 'true' }, icone('poignee')), b,
      boutonSupprimer(`Supprimer la page ${rang + 1}`, () => {
        h.pages.splice(h.pages.indexOf(pg), 1);
        changer();
        aller(h.pages.length ? 'page' : 'couverture', h.pages[Math.min(rang, h.pages.length - 1)]?.id ?? null);
      }, true));
    li.addEventListener('dragstart', (e) => { glisse = pg.id; li.classList.add('glisse'); e.dataTransfer?.setData('text/plain', pg.id); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'; });
    li.addEventListener('dragend', () => { glisse = null; li.classList.remove('glisse'); menu.querySelectorAll('.survol-avant, .survol-apres').forEach((x) => x.classList.remove('survol-avant', 'survol-apres')); });
    li.addEventListener('dragover', (e) => {
      if (!glisse) return;
      e.preventDefault();
      const apres = e.offsetY > li.offsetHeight / 2;
      li.classList.toggle('survol-apres', apres);
      li.classList.toggle('survol-avant', !apres);
    });
    li.addEventListener('dragleave', () => li.classList.remove('survol-avant', 'survol-apres'));
    li.addEventListener('drop', (e) => {
      e.preventDefault();
      if (!glisse || glisse === pg.id) return;
      const depart = h.pages.findIndex((x) => x.id === glisse);
      let cible = rang + (li.classList.contains('survol-apres') ? 1 : 0);
      if (depart < cible) cible--;
      deplacerPage(glisse, cible);
    });
    return li;
  }));
  menu.replaceChildren(...noeuds(
    el('p', { class: 'menu-titre-section', texte: 'Histoire' }),
    el('ul', { class: 'menu-parties' }, ...PARTIES.map(([id, libelle, nomIcone]) => entree(id, libelle, nomIcone))),
    el('div', { class: 'menu-groupe' },
      el('p', { class: 'menu-titre-section', texte: `Pages (${h.pages.length})` }),
      boutonIcone('ajouter', 'Ajouter une page', () => ajouterPage(), 'ajouter-rond')),
    pages,
    el('p', { class: 'discret menu-astuce', texte: 'Glissez une page pour changer son ordre, ou utilisez les boutons Monter et Descendre de la page.' })));
}

function section(titre: string, explication: string, ...enfants: Array<Node | null | false>): Node[] {
  return noeuds(el('h1', { class: 'titre-partie', texte: titre }), el('p', { class: 'explication', texte: explication }), ...enfants);
}

function caseACocher(etiquette: string, valeur: boolean, basculer: (v: boolean) => void, aide?: string): HTMLElement {
  const id = `case-${Math.random().toString(36).slice(2, 8)}`;
  const c = el('input', { type: 'checkbox', id });
  c.checked = valeur;
  c.addEventListener('change', () => { basculer(c.checked); changer(); });
  return el('div', { class: 'champ case' }, c, el('label', { for: id, texte: etiquette }), aide ? el('p', { class: 'aide', texte: aide }) : null);
}

/** Noms, un par ligne */
function champNoms(etiquette: string, noms: string[], changerNoms: (v: string[]) => void, exemple: string): HTMLElement {
  return champZone(etiquette, noms.join('\n'), LIMITES.court * LIMITES.personnes, (v) => {
    changerNoms(v.split('\n').map((n) => n.trim()).filter(Boolean).slice(0, LIMITES.personnes));
  }, 'Un nom par ligne.', 3, exemple);
}

/* Fichiers : image, son (avec conversion AAC), vidéo */

type Nature = 'image' | 'audio' | 'video';
const ACCEPTE: Record<Nature, string> = {
  image: 'image/png,image/jpeg,image/webp,image/gif',
  audio: 'audio/*,.m4a,.mp3,.wav,.webm,.ogg,.flac,.aac,.aif,.aiff',
  video: 'video/mp4,video/webm',
};

/** Aperçu d'un fichier déposé */
function apercuFichier(nature: Nature, id: string): HTMLElement {
  const zoneApercu = el('div', { class: `apercu-fichier apercu-${nature}` }, el('span', { class: 'discret', texte: 'Chargement…' }));
  p.fichiers.adresse(id).then((src) => {
    zoneApercu.replaceChildren(nature === 'image' ? el('img', { src, alt: '' })
      : nature === 'audio' ? el('audio', { src, controls: true, preload: 'metadata' })
        : el('video', { src, controls: true, preload: 'metadata' }));
  }).catch(() => zoneApercu.replaceChildren(el('span', { class: 'alerte', texte: 'Fichier indisponible.' })));
  return zoneApercu;
}

async function deposer(fichier: Blob, sortie: HTMLElement): Promise<string | null> {
  const barre = el('progress', { max: '100', value: '0' });
  sortie.replaceChildren(el('p', {}, 'Envoi du fichier… ', barre));
  try {
    const depot = await p.fichiers.deposer(fichier, { progression: (envoye, total) => { barre.value = total ? Math.round((envoye / total) * 100) : 0; } });
    sortie.replaceChildren();
    return depot.id;
  } catch (erreur) {
    sortie.replaceChildren(el('p', { class: 'alerte', texte: expliquer(erreur) }));
    return null;
  }
}

/**
 * Panneau de conversion d'un son : format et poids du fichier choisi, poids estimé en AAC (.m4a) pour chaque réglage,
 * conversion dans le navigateur, puis poids obtenu ; l'auteur choisit le fichier à déposer. Sans encodeur AAC, la
 * conversion se fait en Opus (.webm), avec ses poids estimés et la mise en garde sur les anciens iPhone et iPad. Rend
 * le fichier choisi, ou null si l'auteur abandonne.
 */
function panneauSon(fichier: File, sortie: HTMLElement): Promise<Blob | null> {
  return new Promise((rendre) => {
    (async () => {
      const debut = new Uint8Array(await fichier.slice(0, 16).arrayBuffer());
      const format = formatSon(debut, fichier.name);
      const titre = el('h3', { texte: 'Convertir le son ?' });
      const infos = el('dl', { class: 'poids-son' },
        el('dt', { texte: 'Fichier choisi' }), el('dd', { texte: fichier.name || 'son' }),
        el('dt', { texte: 'Format actuel' }), el('dd', { texte: format.nom }),
        el('dt', { texte: 'Poids actuel' }), el('dd', {}, el('strong', { texte: poidsLisible(fichier.size) })));
      const duree = el('dd', { texte: 'Calcul…' });
      infos.append(el('dt', { texte: 'Durée' }), duree);
      const estimations = el('div', { class: 'estimations-formats' });
      const actions = el('div', { class: 'actions' });
      const resultat = el('div', { role: 'status' });
      const panneau = el('div', { class: 'panneau-son', role: 'group', 'aria-label': 'Conversion du son' }, titre, infos,
        el('p', { class: 'aide', texte: 'Converti, le son garde une très bonne qualité pour un poids bien moindre : l\'histoire se télécharge plus vite et prend moins de place sur les tablettes. La conversion se fait dans ce navigateur ; le son n\'est envoyé nulle part ailleurs.' }),
        estimations, actions, resultat);
      sortie.replaceChildren(panneau);
      const annuler = bouton('Annuler', () => { sortie.replaceChildren(); rendre(null); }, 'clair');
      const origineDeposable = format.accepte && fichier.size <= MEDIA_MAXIMUM;

      const secondes = await dureeSon(fichier);
      duree.textContent = secondes === null ? 'inconnue (le navigateur ne sait pas lire ce son)' : dureeLisible(secondes);
      const possibles = await Promise.all(REGLAGES.map(async (r) => [r, secondes !== null && await encodagePossible(r) !== null] as const));
      const aac = possibles.some(([r, ok]) => ok && r.format === 'aac');
      const opus = possibles.some(([r, ok]) => ok && r.format === 'opus');
      // AAC de préférence (lu partout) ; Opus si le navigateur ne sait pas encoder en AAC
      const choisi: FormatConversion | null = aac ? 'aac' : opus ? 'opus' : null;
      if (choisi) titre.textContent = `Convertir en ${NOM_FORMAT[choisi]} ?`;

      const listeEstimations = (f: FormatConversion) => el('ul', { class: 'estimations' }, ...reglages(f).map((reglage) => el('li', {},
        el('strong', { texte: reglage.libelle }), ' : ',
        secondes === null ? 'inconnu' : `environ ${poidsLisible(poidsEstime(secondes, reglage))} (${ecart(fichier.size, poidsEstime(secondes, reglage))})`)));
      estimations.replaceChildren(...noeuds(
        el('p', { class: 'sous-titre-panneau', texte: `Poids obtenu avec l'AAC (.m4a)${!aac && secondes !== null ? ' : non disponible dans ce navigateur' : ''}` }),
        listeEstimations('aac'),
        format.aac && format.accepte ? el('p', { class: 'discret', texte: 'Ce fichier est déjà en AAC (.m4a) : le convertir de nouveau baisserait sa qualité, sauf s\'il est encodé à un débit plus élevé.' }) : null,
        choisi === 'opus' ? el('p', { class: 'sous-titre-panneau', texte: 'Poids obtenu avec l\'Opus (.webm)' }) : null,
        choisi === 'opus' ? listeEstimations('opus') : null,
        choisi === 'opus' ? el('p', { class: 'information', texte: 'Ce navigateur ne sait pas encoder en AAC, mais il sait encoder en Opus, encore plus léger. L\'Opus est lu par Chrome, Edge, Firefox, Android et Safari récent, mais pas par les iPhone et iPad antérieurs à iOS 17.4 (mars 2024). Si vos lecteurs en ont, convertissez plutôt en AAC depuis Chrome ou Edge sous Windows ou macOS.' }) : null));

      if (!choisi) {
        resultat.replaceChildren(el('p', { class: 'information', texte: secondes === null
          ? 'Ce navigateur ne sait pas lire ce son : il ne peut pas le convertir.'
          : 'Ce navigateur ne sait pas convertir les sons. Ouvrez l\'éditeur dans Chrome, Edge, Firefox ou Safari récent pour convertir ce son.' }));
        if (!format.accepte) resultat.append(el('p', { class: 'alerte', texte: `Pégase n'accepte pas le format ${format.nom} : convertissez le son en M4A, MP3 ou WAV avant de le déposer.` }));
        else if (fichier.size > MEDIA_MAXIMUM) resultat.append(el('p', { class: 'alerte', texte: `Ce fichier dépasse ${poidsLisible(MEDIA_MAXIMUM)}, la limite de Pégase pour un son.` }));
        actions.replaceChildren(...noeuds(origineDeposable ? bouton('Déposer le fichier d\'origine', () => rendre(fichier), 'principal') : null, annuler));
        return;
      }

      const convertirSon = async (reglage: ReglageSon) => {
        const barre = el('progress', { max: '100', value: '0' });
        actions.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        resultat.replaceChildren(el('p', {}, `Conversion (${NOM_FORMAT[reglage.format]}, ${reglage.libelle})… `, barre));
        try {
          const converti = await convertir(fichier, reglage, (a) => { barre.value = Math.round(a * 100); });
          const plusLourd = converti.size >= fichier.size;
          resultat.replaceChildren(el('p', { class: plusLourd ? 'information' : 'succes' },
            `Poids obtenu avec ${reglage.format === 'aac' ? 'l\'AAC' : 'l\'Opus'} : `, el('strong', { texte: poidsLisible(converti.size) }),
            ` au lieu de ${poidsLisible(fichier.size)} (${ecart(fichier.size, converti.size)}).`,
            plusLourd ? ' Le fichier converti est plus lourd : gardez plutôt l\'original.' : ''));
          const ecouter = el('audio', { controls: true, src: URL.createObjectURL(converti) });
          resultat.append(el('div', { class: 'ecoute' }, el('span', { class: 'discret', texte: 'Écoutez le résultat :' }), ecouter));
          actions.replaceChildren(...noeuds(
            converti.size <= MEDIA_MAXIMUM ? bouton('Déposer le fichier converti', () => rendre(converti), plusLourd ? 'secondaire' : 'principal', undefined, 'convertir') : null,
            origineDeposable ? bouton('Déposer le fichier d\'origine', () => rendre(fichier), plusLourd ? 'principal' : 'secondaire') : null,
            annuler));
        } catch (erreur) {
          resultat.replaceChildren(el('p', { class: 'alerte', texte: `La conversion a échoué : ${erreur instanceof Error ? erreur.message : String(erreur)}${format.accepte ? ' Le fichier d\'origine peut être déposé tel quel.' : ''}` }));
          actions.querySelectorAll('button').forEach((b) => { b.disabled = false; });
        }
      };
      actions.replaceChildren(...noeuds(
        ...possibles.filter(([r, ok]) => ok && r.format === choisi).map(([r]) => bouton(`Convertir : ${r.libelle}`, () => { convertirSon(r); }, r.id === 'voix' ? 'principal' : 'secondaire', undefined, 'convertir')),
        origineDeposable ? bouton('Garder le fichier d\'origine', () => rendre(fichier), 'secondaire') : null,
        annuler));
    })().catch((erreur) => {
      sortie.replaceChildren(el('p', { class: 'alerte', texte: expliquer(erreur) }));
      rendre(null);
    });
  });
}

/** Choix d'un fichier : aperçu du fichier déposé, Choisir / Remplacer, Retirer ; panneau de conversion pour un son */
function choixFichier(nature: Nature, etiquette: string, valeur: string | null, changerFichier: (id: string | null) => void): HTMLElement {
  const sortie = el('div', { class: 'sortie-fichier' });
  const entree = el('input', { type: 'file', accept: ACCEPTE[nature], class: 'visuellement-cache', tabindex: '-1', 'aria-hidden': 'true' });
  const texteChoisir = valeur ? 'Remplacer' : 'Choisir un fichier';
  const choisir = bouton(texteChoisir, () => entree.click(), 'secondaire petit', `${texteChoisir} : ${etiquette}`, nature === 'image' ? 'image' : nature === 'audio' ? 'son' : 'video');
  const retirer = valeur ? bouton('Retirer', () => { changerFichier(null); changer(); afficherOnglet(); }, 'clair petit', `Retirer : ${etiquette}`) : null;
  entree.addEventListener('change', async () => {
    const fichier = entree.files?.[0];
    entree.value = '';
    if (!fichier) return;
    let envoi: Blob | null = fichier;
    if (nature === 'audio') {
      envoi = await panneauSon(fichier, sortie);
    } else if (nature === 'video' && fichier.size > MEDIA_MAXIMUM) {
      sortie.replaceChildren(el('p', { class: 'alerte', texte: `Cette vidéo pèse ${poidsLisible(fichier.size)} : Pégase accepte ${poidsLisible(MEDIA_MAXIMUM)} au plus. Raccourcissez-la ou réduisez sa définition.` }));
      return;
    }
    if (!envoi) return;
    const id = await deposer(envoi, sortie);
    if (!id) return;
    changerFichier(id);
    changer();
    afficherOnglet();
  });
  return el('div', { class: 'champ fichier' },
    el('p', { class: 'etiquette', texte: etiquette }),
    valeur ? apercuFichier(nature, valeur) : el('p', { class: 'discret', texte: 'Aucun fichier.' }),
    el('div', { class: 'actions' }, choisir, retirer), entree, sortie);
}

/* Transitions */

function adresseOuNull(id: string | null): Promise<string | null> {
  return id ? p.fichiers.adresse(id).catch(() => null) : Promise.resolve(null);
}

function choixTransition(t: Transition): Node[] {
  const essai = bouton('Écouter le son', async () => {
    deverrouillerAudio();
    essai.disabled = true;
    await jouerSon(t.son, t.son === 'perso' ? await adresseOuNull(t.fichier) : null);
    essai.disabled = false;
  }, 'clair petit', undefined, 'lecture');
  essai.disabled = t.son === 'aucun' || (t.son === 'perso' && !t.fichier);
  return noeuds(
    el('div', { class: 'ligne-champs' },
      champListe('Son entre les pages', t.son, SONS, (v) => { t.son = v as Transition['son']; changer(); afficherOnglet(); }),
      el('div', { class: 'champ-action' }, essai)),
    t.son === 'perso' ? choixFichier('audio', 'Son déposé (court : une ou deux secondes)', t.fichier, (id) => { t.fichier = id; }) : null,
    champListe('Effet visuel', t.visuel, VISUELS, (v) => { t.visuel = v as Transition['visuel']; changer(); }),
    el('p', { class: 'aide', texte: 'Le son est joué avant la page, puis la page apparaît avec l\'effet choisi. Sur un appareil réglé pour réduire les animations, l\'effet n\'est pas joué.' }));
}

/* Blocs d'une page */

const NOMS_BLOCS: Record<TypeBloc, [string, string]> = { texte: ['Texte', 'texte'], image: ['Image', 'image'], audio: ['Son', 'son'], video: ['Vidéo', 'video'] };

function editeurBloc(b: Bloc): Node[] {
  switch (b.type) {
    case 'texte':
      return [champZone('Texte', b.texte, LIMITES.texte, (v) => { b.texte = v; changer(); afficherMenu(); }, 'Une ligne vide sépare deux paragraphes ; **gras** et *italique*.', 5, 'Ex. : Il était une fois un loup qui rêvait de voler.')];
    case 'image':
      return noeuds(choixFichier('image', 'Image', b.fichier, (id) => { b.fichier = id; }),
        champTexte('Texte alternatif', b.alt, LIMITES.court * 2, (v) => { b.alt = v; changer(); }, 'Décrit l\'image pour les lecteurs d\'écran.', 'Ex. : Un loup gris regarde les oiseaux'),
        champTexte('Légende (facultative)', b.legende, LIMITES.court * 2, (v) => { b.legende = v; changer(); }));
    case 'audio':
    case 'video':
      return noeuds(choixFichier(b.type, b.type === 'audio' ? 'Son' : 'Vidéo', b.fichier, (id) => { b.fichier = id; }),
        champTexte('Titre (facultatif)', b.titre, LIMITES.court, (v) => { b.titre = v; changer(); }),
        champZone('Transcription', b.transcription, LIMITES.transcription, (v) => { b.transcription = v; changer(); }, 'Pour les personnes sourdes ou malentendantes : ce qu\'on entend.', 3));
  }
}

function listeBlocs(pg: Page): HTMLElement {
  const blocs = pg.blocs;
  return el('ol', { class: 'elements blocs' }, ...blocs.map((b, rang) => {
    const [nom, nomIcone] = NOMS_BLOCS[b.type];
    const monter = bouton('Monter', () => { [blocs[rang - 1], blocs[rang]] = [blocs[rang], blocs[rang - 1]]; changer(); afficherOnglet(); }, 'petit', `Monter le bloc ${nom} ${rang + 1}`, 'monter');
    monter.disabled = rang === 0;
    const descendre = bouton('Descendre', () => { [blocs[rang + 1], blocs[rang]] = [blocs[rang], blocs[rang + 1]]; changer(); afficherOnglet(); }, 'petit', `Descendre le bloc ${nom} ${rang + 1}`, 'descendre');
    descendre.disabled = rang === blocs.length - 1;
    return el('li', { class: `element bloc bloc-${b.type}` },
      el('div', { class: 'entete-bloc' }, el('span', { class: 'type-bloc' }, icone(nomIcone), nom),
        el('div', { class: 'actions' }, monter, descendre,
          boutonSupprimer(`Supprimer le bloc ${nom} ${rang + 1}`, () => { blocs.splice(rang, 1); changer(); afficherOnglet(); afficherMenu(); }, true))),
      ...editeurBloc(b));
  }));
}

/* Parties */

const ONGLET: Record<Onglet, () => Node[]> = {
  couverture: () => section('Couverture', 'La page d\'accueil de l\'histoire : son image, son titre et ce qui donne envie de la lire. L\'image de couverture sert aussi de vignette dans PégaseLab.',
    champTexte('Titre', h.titre, LIMITES.court, (v) => { h.titre = v; changer(); }, undefined, 'Ex. : Le loup qui voulait voler'),
    champTexte('Sous-titre (facultatif)', h.sousTitre, LIMITES.court, (v) => { h.sousTitre = v; changer(); }),
    choixFichier('image', 'Image de couverture', h.couverture.fichier, (id) => { h.couverture.fichier = id; }),
    champTexte('Texte alternatif de la couverture', h.couverture.alt, LIMITES.court * 2, (v) => { h.couverture.alt = v; changer(); }, 'Décrit l\'image pour les lecteurs d\'écran.'),
    champZone('Résumé (facultatif)', h.resume, LIMITES.texte, (v) => { h.resume = v; changer(); }, 'Montré sur la couverture.', 3),
    champTexte('Âge conseillé (facultatif)', h.age, 40, (v) => { h.age = v; changer(); }, 'Montré « À partir de … » sur la couverture.', 'Ex. : 6 ans')),

  credits: () => section('Crédits', 'Qui a fait le livre. Les crédits sont montrés sur la couverture et sur la page de fin.',
    champNoms('Auteurs du texte', h.credits.auteurs, (v) => { h.credits.auteurs = v; changer(); }, 'Ex. : Classe de CM1 de l\'école Jules-Ferry'),
    champNoms('Illustrateurs', h.credits.illustrateurs, (v) => { h.credits.illustrateurs = v; changer(); }, 'Ex. : Léa'),
    champNoms('Voix (narration)', h.credits.voix, (v) => { h.credits.voix = v; changer(); }, 'Ex. : Tom'),
    champTexte('Éditeur', h.credits.editeur, LIMITES.court, (v) => { h.credits.editeur = v; changer(); }, undefined, 'Ex. : École Jules-Ferry'),
    champTexte('Collection', h.credits.collection, LIMITES.court, (v) => { h.credits.collection = v; changer(); }, undefined, 'Ex. : Contes de la classe')),

  interface: () => {
    const themes = el('div', { class: 'themes', role: 'radiogroup', 'aria-label': 'Thème' }, ...Object.entries(THEMES).map(([numero, t]) => {
      const n = Number(numero);
      const choisi = h.interface.theme === n;
      const pastille = el('span', { class: 'pastille', 'aria-hidden': 'true' }, el('span', { class: 'pastille-bandeau' }), el('span', { class: 'pastille-bouton' }));
      const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(choisi), class: choisi ? 'theme choisi' : 'theme' }, pastille, t.nom);
      for (const [propriete, valeur] of [['--fond', t.fond], ['--bandeau', t.bandeau], ['--bouton', t.bouton]]) pastille.style.setProperty(propriete, `#${valeur}`);
      b.addEventListener('click', () => { h.interface.theme = n; changer(); afficherOnglet(); });
      return b;
    }));
    return section('Interface', 'L\'apparence du livre : couleurs et police du thème, taille du texte.',
      el('div', { class: 'champ' }, el('p', { class: 'etiquette', texte: 'Thème' }), themes),
      champListe('Taille du texte', h.interface.taille, TAILLES, (v) => { h.interface.taille = v as Histoire['interface']['taille']; changer(); }),
      el('p', { class: 'aide', texte: 'Voyez le résultat dans l\'aperçu.' }));
  },

  lecture: () => section('Lecture et transitions', 'Ce qui se passe quand on tourne les pages. Chaque page peut aussi avoir sa propre transition.',
    el('h2', { texte: 'Transition entre les pages' }),
    ...choixTransition(h.lecture.transition),
    el('h2', { texte: 'Narration' }),
    caseACocher('Lancer la narration de chaque page à son ouverture', h.lecture.narrationAuto, (v) => { h.lecture.narrationAuto = v; },
      'Sinon, le lecteur appuie sur « Écouter la page ». Le navigateur peut bloquer la première lecture automatique : le bouton reste toujours là.'),
    caseACocher('Lecture enchaînée : passer seul à la page suivante à la fin de la narration', h.lecture.enchainee, (v) => { h.lecture.enchainee = v; },
      'Pratique pour une histoire écoutée sans toucher l\'écran. Les boutons Précédent et Suite restent disponibles.')),

  page: () => {
    const rang = h.pages.findIndex((pg) => pg.id === pageChoisie);
    if (rang < 0) return section('Page', 'Cette page n\'existe plus.');
    const pg = h.pages[rang];
    const ajouts = el('div', { class: 'ajout-blocs' }, el('span', { class: 'discret', texte: 'Ajouter un bloc :' }),
      ...(['texte', 'image', 'audio', 'video'] as TypeBloc[]).map((type) => {
        const b = bouton(NOMS_BLOCS[type][0], () => { pg.blocs.push(nouveauBloc(type)); changer(); afficherOnglet(); contenu.querySelector<HTMLElement>('.blocs > li:last-child textarea, .blocs > li:last-child button')?.focus(); }, 'secondaire petit', `Ajouter un bloc ${NOMS_BLOCS[type][0]}`, NOMS_BLOCS[type][1]);
        b.disabled = pg.blocs.length >= LIMITES.blocs;
        return b;
      }));
    const monter = bouton('Monter', () => deplacerPage(pg.id, rang - 1), 'petit', 'Monter la page', 'monter');
    monter.disabled = rang === 0;
    const descendre = bouton('Descendre', () => deplacerPage(pg.id, rang + 1), 'petit', 'Descendre la page', 'descendre');
    descendre.disabled = rang === h.pages.length - 1;
    const propre = pg.transition;
    return section(`Page ${rang + 1}`, 'Une page de l\'histoire : ses blocs (texte, image, son, vidéo), sa narration et, si besoin, sa propre transition.',
      el('div', { class: 'actions actions-page' }, monter, descendre,
        bouton('Voir dans l\'aperçu', () => { apercuDepart = rang + 1; aller('apercu'); }, 'clair petit', undefined, 'oeil'),
        bouton('Ajouter une page après', () => ajouterPage(rang), 'clair petit', undefined, 'ajouter')),
      champTexte('Titre de la page (facultatif)', pg.titre, LIMITES.court, (v) => { pg.titre = v; changer(); afficherMenu(); }, 'Montré dans le sommaire ; sinon, le début du texte.'),
      champListe('Mise en page', pg.mise, MISES, (v) => { pg.mise = v as Page['mise']; changer(); }),
      el('h2', { texte: 'Blocs' }),
      pg.blocs.length ? listeBlocs(pg) : el('p', { class: 'discret', texte: 'Aucun bloc.' }),
      ajouts,
      el('h2', { texte: 'Narration de la page' }),
      choixFichier('audio', 'Son de la narration', pg.narration.fichier, (id) => { pg.narration.fichier = id; }),
      champZone('Texte lu (transcription)', pg.narration.transcription, LIMITES.transcription, (v) => { pg.narration.transcription = v; changer(); }, 'Facultatif si le texte de la page est celui qui est lu.', 3),
      el('h2', { texte: 'Transition avant cette page' }),
      caseACocher('Transition particulière pour cette page', !!propre, (v) => { pg.transition = v ? { ...h.lecture.transition } : null; afficherOnglet(); },
        'Sinon, celle de la partie « Lecture et transitions ».'),
      ...(propre ? choixTransition(propre) : []));
  },

  apercu: () => {
    const cadre = el('div', { class: 'cadre-apercu' });
    livre = afficherLivre(cadre, normaliser(JSON.parse(JSON.stringify(h))), { adresse: (id) => p.fichiers.adresse(id), depart: apercuDepart });
    apercuDepart = 0;
    return section('Aperçu', 'L\'histoire telle que les lecteurs la verront. Rien n\'est compté dans les résultats.', cadre);
  },

  publication: () => {
    const problemes = problemesPublication(h);
    const astuces = conseils(h);
    const sortie = el('div', { role: 'status' });
    const publier = bouton('Publier l\'histoire', () => { publierHistoire(sortie); }, 'principal', undefined, 'publier');
    publier.disabled = problemes.length > 0;
    const blocs: Array<HTMLElement | null> = [
      el('div', { class: 'droits' },
        caseACocher('Je détiens les droits sur les textes, images, sons et vidéos de cette histoire, ou l\'autorisation de leurs auteurs.', h.droits, (v) => { h.droits = v; afficherOnglet(); }),
        el('p', { class: 'aide', texte: 'Publiée, l\'histoire peut être lue par toute personne qui connaît son code. Pour des élèves, recueillez l\'autorisation des familles avant de publier leurs voix, leurs dessins ou leurs photos.' })),
      problemes.length ? el('ul', { class: 'alerte' }, ...problemes.map((t) => el('li', { texte: t }))) : el('p', { class: 'succes', texte: 'L\'histoire est prête à être publiée.' }),
      sonsWebm(),
      astuces.length ? el('details', { class: 'conseils' }, el('summary', { texte: `Conseils (${astuces.length})` }), el('ul', {}, ...astuces.map((t) => el('li', { texte: t })))) : null,
      publier, sortie,
    ];
    const publication = projet.publication;
    if (publication && !publication.retrait) {
      blocs.push(el('div', { class: 'publication' },
        el('p', {}, 'Code de l\'histoire : ', el('code', { texte: publication.code })),
        el('p', { class: 'discret', texte: `Publiée le ${new Date(publication.publie).toLocaleString('fr-FR')}. Après chaque modification, publiez de nouveau : le code ne change pas.` }),
        el('p', { texte: 'Les lecteurs ouvrent l\'histoire dans le lecteur de Pégase ou dans PégaseLab avec ce code. Une fois téléchargée, elle se lit sans réseau.' })));
    } else if (publication?.retrait) {
      blocs.push(el('div', { class: 'publication retrait' },
        el('p', {}, el('strong', { texte: publication.retrait === 'desinstalle' ? 'Histoire désinstallée des mobiles' : 'Histoire dépubliée' }), ' (code ', el('code', { texte: publication.code }), ').'),
        el('p', { class: 'discret', texte: 'Publiez-la de nouveau pour la rétablir : le code ne change pas.' })));
    }
    blocs.push(blocIntegration({
      pegase: p, projet: projet.id, publication, nom: 'l\'histoire', feminin: true, visiteurs: 'la lisent', sessions: 'Lectures', niveau: 2, expliquer,
      changer: (nouvelle) => { projet = { ...projet, publication: nouvelle }; afficherOnglet(); },
    }));
    if (publication && publication.retrait !== 'desinstalle') {
      const sortieRetrait = el('div', { role: 'status' });
      blocs.push(el('div', { class: 'retirer' },
        el('h2', { texte: 'Retirer l\'histoire' }),
        el('div', { class: 'actions-retrait' },
          publication.retrait ? null : bouton('Dépublier', () => { retirerHistoire(false, sortieRetrait); }, 'secondaire', undefined, 'depublier'),
          bouton('Désinstaller des mobiles', () => { retirerHistoire(true, sortieRetrait); }, 'danger', undefined, 'desinstaller')),
        el('p', { class: 'discret', texte: 'Dépubliée, elle ne peut plus être téléchargée ; désinstallée, elle est en plus effacée des appareils qui l\'ont gardée, dès leur prochaine connexion.' }),
        sortieRetrait));
    }
    return section('Publication', 'Publiée, l\'histoire se lit dans le lecteur de Pégase et dans PégaseLab, avec ou sans réseau une fois téléchargée.', ...blocs);
  },

  resultats: () => {
    const sortie = el('div', { role: 'status' }, el('p', { class: 'discret', texte: 'Chargement…' }));
    chargerResultats(sortie);
    return section('Résultats', 'Des compteurs anonymes : aucune information sur les lecteurs (ni nom, ni pseudo) n\'est recueillie. L\'aperçu n\'est pas compté.', sortie);
  },

  aide: () => section('Aide', 'Comment écrire une histoire et la publier.',
    el('ol', { class: 'aide-etapes' },
      el('li', {}, el('strong', { texte: 'Couverture et crédits' }), ' : le titre, l\'image de couverture, le résumé, l\'âge conseillé ; les auteurs, illustrateurs, voix, l\'éditeur et la collection.'),
      el('li', {}, el('strong', { texte: 'Pages' }), ' : le bouton + ajoute une page ; glissez les pages pour les réordonner. Chaque page a des blocs Texte, Image, Son et Vidéo, et peut être lue à voix haute (narration).'),
      el('li', {}, el('strong', { texte: 'Sons' }), ' : à chaque son déposé, l\'éditeur propose de le convertir en AAC (.m4a) et montre le poids actuel et le poids obtenu. La voix se contente de 64 kb/s en mono ; la musique demande 128 kb/s en stéréo.'),
      el('li', {}, el('strong', { texte: 'Transitions' }), ' : un son (page qui tourne, carillon, clochette ou votre son) et un effet visuel entre les pages, pour toute l\'histoire ou pour une page.'),
      el('li', {}, el('strong', { texte: 'Lecture' }), ' : boutons Précédent et Suite, flèches du clavier ou glissement du doigt ; sommaire des pages ; narration automatique et lecture enchaînée au choix.'),
      el('li', {}, el('strong', { texte: 'Publication' }), ' : cochez la case des droits, puis publiez. L\'histoire reçoit un code à donner aux lecteurs.')),
    el('p', { class: 'discret centre', texte: 'Les modifications sont enregistrées automatiquement quelques secondes après chaque changement.' })),
};
let apercuDepart = 0;

/** Sons WebM (Opus) de l'histoire : mise en garde pour les anciens iPhone et iPad (liste des fichiers déposés) */
function sonsWebm(): HTMLElement {
  const zoneAvertissement = el('div', { class: 'avertissement-webm' });
  const cites = new Set(fichiersCites(h));
  p.fichiers.lister().then((fichiers) => {
    const n = fichiers.filter((f) => f.type === 'audio/webm' && cites.has(f.id)).length;
    if (!n) return;
    zoneAvertissement.replaceChildren(el('p', { class: 'information', texte: `${n === 1 ? 'Un son est' : `${n} sons sont`} au format Opus (.webm) : ${n === 1 ? 'il n\'est pas lu' : 'ils ne sont pas lus'} par les iPhone et iPad antérieurs à iOS 17.4 (mars 2024). Le lecteur y affiche un message à la place. Pour ces appareils, déposez ${n === 1 ? 'ce son' : 'ces sons'} en AAC (.m4a) ou en MP3.` }));
  }).catch(() => undefined);
  return zoneAvertissement;
}

async function chargerResultats(sortie: HTMLElement): Promise<void> {
  if (!projet.publication) {
    sortie.replaceChildren(el('p', { class: 'information', texte: 'Publiez l\'histoire : les compteurs apparaîtront ici dès les premières lectures.' }));
    return;
  }
  if (!await p.permissions.possede('resultats:lire').catch(() => false)) {
    sortie.replaceChildren(el('p', { class: 'information', texte: 'L\'administrateur de Pégase n\'a pas accordé à l\'extension la lecture des résultats.' }));
    return;
  }
  try {
    const liste = await p.resultats.lister(projet.id);
    const c = compter(liste, h.pages.length);
    const tuile = (valeur: string, libelle: string) => el('div', { class: 'tuile' }, el('strong', { texte: valeur }), el('span', { texte: libelle }));
    const max = Math.max(1, ...c.arrets);
    sortie.replaceChildren(...noeuds(
      el('div', { class: 'tuiles' },
        tuile(String(c.commencees), 'lectures commencées'),
        tuile(String(c.terminees), 'histoires lues jusqu\'au bout'),
        tuile(c.commencees ? `${Math.round((c.terminees / c.commencees) * 100)} %` : '—', 'de lectures terminées'),
        tuile(c.arretPrincipal ? (c.arretPrincipal.page === 0 ? 'Couverture' : `Page ${c.arretPrincipal.page}`) : '—', 'arrêt le plus fréquent')),
      c.commencees > c.terminees ? el('div', { class: 'arrets' },
        el('h2', { texte: 'Où les lecteurs s\'arrêtent' }),
        el('table', { class: 'table-arrets' },
          el('thead', {}, el('tr', {}, el('th', { scope: 'col', texte: 'Page' }), el('th', { scope: 'col', texte: 'Lectures arrêtées' }))),
          el('tbody', {}, ...c.arrets.map((n, rang) => {
            const barre = el('span', { class: 'barre' });
            barre.style.setProperty('--part', `${Math.round((n / max) * 100)}%`);
            return n ? el('tr', {}, el('th', { scope: 'row', texte: rang === 0 ? 'Couverture' : `${rang}. ${titrePage(h.pages[rang - 1], rang - 1, 40)}` }), el('td', {}, barre, String(n))) : null;
          })))) : null,
      el('p', { class: 'discret', texte: 'Une lecture compte pour une ouverture de l\'histoire dans le lecteur. Les lectures hors ligne sont comptées au retour du réseau.' })));
  } catch (erreur) {
    sortie.replaceChildren(el('p', { class: 'alerte', texte: expliquer(erreur) }));
  }
}

async function publierHistoire(sortie?: HTMLElement): Promise<void> {
  if (problemesPublication(h).length > 0) {
    aller('publication');
    return;
  }
  if (modifie && !await enregistrer()) return;
  try {
    const publication: Publication = await p.projets.publier(projet.id, { vignette: h.couverture.fichier });
    projet = await p.projets.lire<Histoire>(projet.id);
    afficherCode();
    if (onglet === 'publication') afficherOnglet();
    (sortie && sortie.isConnected ? sortie : etat).replaceChildren(el('span', { class: 'succes', texte: `Histoire publiée : code ${publication.code}.` }));
  } catch (erreur) {
    (sortie && sortie.isConnected ? sortie : etat).replaceChildren(el('span', { class: 'alerte', texte: expliquer(erreur) }));
  }
}

async function retirerHistoire(desinstaller: boolean, sortie: HTMLElement): Promise<void> {
  try {
    await (desinstaller ? p.projets.desinstaller(projet.id) : p.projets.depublier(projet.id));
    projet = await p.projets.lire<Histoire>(projet.id);
    afficherCode();
    afficherOnglet();
    etat.replaceChildren(el('span', { class: 'succes', texte: desinstaller ? 'Histoire désinstallée des mobiles.' : 'Histoire dépubliée.' }));
  } catch (erreur) {
    (sortie.isConnected ? sortie : etat).replaceChildren(el('span', { class: 'alerte', texte: expliquer(erreur) }));
  }
}

function afficherOnglet(): void {
  livre?.arreter();
  livre = null;
  contenu.classList.toggle('partie-large', onglet === 'apercu');
  contenu.replaceChildren(...ONGLET[onglet]());
}

/** Bandeau : histoire, code et version de la publication, Mes histoires, Enregistrer, Publier, Aide */
const code = el('p', { class: 'bandeau-code' });
function afficherCode(): void {
  const publication = projet.publication;
  code.replaceChildren(...(publication && !publication.retrait
    ? ['Code de l\'histoire : ', el('strong', { texte: publication.code }), el('span', { class: 'version', texte: `Version ${publication.version}` })]
    : publication
      ? [el('span', { class: 'non-publiee', texte: publication.retrait === 'desinstalle' ? 'Histoire désinstallée des mobiles' : 'Histoire dépubliée' }), ` (code ${publication.code})`]
      : [el('span', { class: 'non-publiee', texte: 'Histoire non publiée' })]));
}
const editeurTitre = el('p', { class: 'editeur-titre', texte: projet.titre });
const boutonMenu = bouton('Menu de l\'histoire', () => { menu.classList.toggle('ouvert'); boutonMenu.setAttribute('aria-expanded', String(menu.classList.contains('ouvert'))); }, 'bouton-menu', undefined, 'menu');
boutonMenu.setAttribute('aria-expanded', 'false');
const bandeau = el('header', { class: 'bandeau-editeur' },
  el('div', { class: 'bandeau-titre' }, el('span', { class: 'bandeau-icone' }, icone('livre')),
    el('div', {}, editeurTitre, code)),
  el('div', { class: 'bandeau-actions' },
    etat,
    bouton('Mes histoires', async () => { if (!modifie || await enregistrer()) p.naviguer('histoires'); }, 'secondaire', undefined, 'retour'),
    boutonEnregistrer,
    bouton('Publier', () => { publierHistoire(); }, 'principal', undefined, 'publier'),
    bouton('Aide', () => aller('aide'), 'clair', undefined, 'aide')));

zone.replaceChildren(el('div', { class: 'editeur' }, bandeau, boutonMenu, el('div', { class: 'corps' }, menu, el('div', { class: 'cote-droit' }, contenu))));
afficherCode();
afficherMenu();
afficherOnglet();

/**
 * Hauteur du cadre : sur un grand écran, celle de l'écran, menu et partie de droite défilant chacun de leur côté ; sur
 * un petit écran, celle du contenu, menu replié en haut
 */
const ecranLarge = () => innerWidth >= 900;
function hauteurCadre(): void {
  document.documentElement.classList.toggle('mode-ecran', ecranLarge());
  const hauteur = ecranLarge() ? Math.max(560, Math.min(1400, (screen.availHeight || 900) - 220)) : Math.ceil(zone.scrollHeight) + 24;
  p.pont.signal('hauteur', { hauteur });
}
hauteurCadre();
addEventListener('resize', hauteurCadre);
new ResizeObserver(() => { if (!ecranLarge()) hauteurCadre(); }).observe(zone);
