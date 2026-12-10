import type { BarreJoueur } from '@pegase/extension-sdk';
import { el, icone, noeuds } from './dom.js';
import {
  lignesCredits, paragraphes, POLICES, THEMES, titrePage, transitionDe, type Bloc, type Histoire, type Page,
} from './modele.js';
import { lecture, type Lecture } from './resultats.js';
import { classeEffet, deverrouillerAudio, DUREE_EFFET, jouerSon } from './transitions.js';

/**
 * Le livre : couverture (page d'accueil), pages, page de fin. Navigation par les boutons « Précédent » et « Suite »,
 * les flèches du clavier ou un glissement du doigt ; sommaire des pages. Avant chaque page : son puis effet de
 * transition, puis narration de la page (automatique ou au bouton « Écouter »), et page suivante à la fin de la
 * narration en lecture enchaînée. Utilisé par le joueur (lecteur de Pégase, PégaseLab) et par l'aperçu de l'éditeur.
 *
 * Positions : 0 la couverture, 1 à N les pages, N + 1 la fin.
 */

export interface OptionsLivre {
  /** adresse d'un fichier déposé (fichiers.adresse), pour <img>, <audio>, <video> */
  adresse(id: string): Promise<string>;
  /** barre d'actions de l'hôte (Pégase 1.61.0) : Accueil (couverture), Sommaire, rang de la page ; null : boutons dans la page */
  barre?: {
    definir(barre: BarreJoueur): Promise<unknown>;
    surAction(rappel: (id: string) => void): void;
  } | null;
  /** résultat anonyme de la lecture, à chaque page (joueur seulement) */
  resultat?(l: Lecture): void;
  /** page où la lecture s'est arrêtée sur cet appareil (joueur.etat), pour la reprendre */
  memoire?: { lire(): Promise<number | null>; ecrire(position: number): void } | null;
  /** position d'ouverture (aperçu d'une page dans l'éditeur) */
  depart?: number;
}

export interface Livre {
  aller(position: number): void;
  position(): number;
  arreter(): void;
}

const couleur = (hex: string) => `#${hex}`;

/** Thème et taille du texte, par le CSSOM (la politique du Core refuse les attributs style) */
export function appliquerTheme(racine: HTMLElement, h: Histoire): void {
  const t = THEMES[h.interface.theme];
  const variables: Record<string, string> = {
    '--livre-bandeau': couleur(t.bandeau), '--livre-bandeau-texte': couleur(t.bandeauTexte), '--livre-fond': couleur(t.fond),
    '--livre-fond-degrade': couleur(t.fondDegrade), '--livre-texte': couleur(t.texte), '--livre-carte': couleur(t.carte),
    '--livre-discret': couleur(t.discret), '--livre-bordure': couleur(t.bordure), '--livre-bouton': couleur(t.bouton),
    '--livre-bouton-texte': couleur(t.boutonTexte), '--livre-police': POLICES[t.police], '--livre-arrondi': `${t.arrondi}px`,
  };
  for (const [nom, valeur] of Object.entries(variables)) racine.style.setProperty(nom, valeur);
  racine.classList.remove('taille-normale', 'taille-grande', 'taille-tres-grande');
  racine.classList.add(`taille-${h.interface.taille}`);
}

/** Texte en paragraphes, gras et italique construits sans innerHTML */
function blocTexte(t: string): Node[] {
  return paragraphes(t).map((segments) => el('p', {}, ...segments.map((s) => (s.gras ? el('strong', { texte: s.texte }) : s.italique ? el('em', { texte: s.texte }) : s.texte))));
}

function transcription(t: string, libelle = 'Transcription'): HTMLElement | null {
  if (!t.trim()) return null;
  return el('details', { class: 'transcription' }, el('summary', { texte: libelle }), ...blocTexte(t));
}

export function afficherLivre(zone: HTMLElement, h: Histoire, options: OptionsLivre): Livre {
  const total = h.pages.length;
  const fin = total + 1;
  let position = -1;
  let arrete = false;
  let sommaireOuvert = false;
  const vues = new Set<number>();
  /** jeton de la page affichée : les suites asynchrones d'une page quittée s'arrêtent */
  let jeton = 0;
  const adresses = new Map<string, Promise<string | null>>();
  const adresse = (id: string) => {
    if (!adresses.has(id)) adresses.set(id, options.adresse(id).catch(() => null));
    return adresses.get(id)!;
  };

  const racine = el('div', { class: 'livre' });
  appliquerTheme(racine, h);
  const scene = el('div', { class: 'scene' });
  const annonce = el('p', { class: 'visuellement-cache', 'aria-live': 'polite' });
  const boutonPrecedent = el('button', { type: 'button', class: 'nav-precedent' }, icone('precedent'), el('span', { texte: 'Précédent' }));
  const boutonSuite = el('button', { type: 'button', class: 'nav-suite' }, el('span', { texte: 'Suite' }), icone('suivant'));
  const rang = el('span', { class: 'nav-rang' });
  const boutonSommaire = el('button', { type: 'button', class: 'nav-sommaire', 'aria-haspopup': 'dialog' }, icone('sommaire'), el('span', { texte: 'Sommaire' }));
  const navigation = el('nav', { class: 'navigation-livre', 'aria-label': 'Navigation dans l\'histoire' },
    boutonPrecedent, el('div', { class: 'nav-milieu' }, rang, options.barre ? null : boutonSommaire), boutonSuite);
  const fond = el('div', { class: 'livre-contenu' }, scene, navigation);
  racine.append(fond, annonce);
  zone.replaceChildren(racine);

  boutonPrecedent.addEventListener('click', () => { deverrouillerAudio(); aller(position - 1); });
  boutonSuite.addEventListener('click', () => { deverrouillerAudio(); aller(position + 1); });
  boutonSommaire.addEventListener('click', () => ouvrirSommaire());

  /* Barre de l'hôte */
  let derniereBarre = '';
  function majBarre(): void {
    if (!options.barre || arrete) return;
    const barre: BarreJoueur = {
      actions: [
        { id: 'accueil', libelle: 'Couverture', courante: position === 0 && !sommaireOuvert },
        { id: 'etapes', libelle: 'Sommaire', courante: sommaireOuvert },
      ],
      ...(position >= 1 && position <= total ? { statut: `${position}/${total}` } : position === fin ? { statut: 'Fin' } : {}),
    };
    const json = JSON.stringify(barre);
    if (json === derniereBarre) return;
    derniereBarre = json;
    options.barre.definir(barre).catch(() => undefined);
  }
  options.barre?.surAction((id) => {
    deverrouillerAudio();
    if (id === 'accueil') {
      fermerSommaire();
      aller(0);
    } else if (id === 'etapes') {
      if (sommaireOuvert) fermerSommaire();
      else ouvrirSommaire();
    }
  });

  /* Médias de la page : arrêtés en la quittant */
  function arreterMedias(): void {
    for (const m of racine.querySelectorAll<HTMLMediaElement>('audio, video')) m.pause();
  }

  /**
   * Son ou vidéo que l'appareil ne sait pas lire (par exemple un son Opus sur un iPhone antérieur à iOS 17.4) : message
   * à la place du lecteur muet
   */
  function surIllisible(lecteur: HTMLMediaElement, remplacer: (message: HTMLElement) => void): void {
    lecteur.addEventListener('error', () => {
      if (lecteur.error?.code !== MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED && lecteur.error?.code !== MediaError.MEDIA_ERR_DECODE) return;
      remplacer(el('p', { class: 'media-illisible', role: 'note', texte: `${lecteur instanceof HTMLVideoElement ? 'Cette vidéo' : 'Ce son'} ne peut pas être lu${lecteur instanceof HTMLVideoElement ? 'e' : ''} sur cet appareil. Mettez à jour son système ou lisez l'histoire sur un autre appareil.` }));
    });
  }

  function media(id: string | null, rendu: (src: string) => HTMLElement, absent: string): HTMLElement {
    const conteneur = el('div', { class: 'media-attente' }, el('p', { class: 'discret', texte: id ? 'Chargement…' : absent }));
    if (id) {
      adresse(id).then((src) => {
        const contenu = src ? rendu(src) : el('p', { class: 'discret', texte: 'Fichier indisponible.' });
        if (contenu instanceof HTMLMediaElement) surIllisible(contenu, (message) => contenu.replaceWith(message));
        conteneur.replaceChildren(contenu);
        conteneur.classList.remove('media-attente');
      });
    }
    return conteneur;
  }

  function bloc(b: Bloc, enFond = false): HTMLElement | null {
    switch (b.type) {
      case 'texte':
        return b.texte.trim() ? el('div', { class: 'bloc-texte' }, ...blocTexte(b.texte)) : null;
      case 'image':
        if (!b.fichier) return null;
        return el('figure', { class: enFond ? 'bloc-image en-fond' : 'bloc-image' },
          media(b.fichier, (src) => el('img', { src, alt: b.alt, loading: 'lazy' }), ''),
          b.legende.trim() ? el('figcaption', { texte: b.legende }) : null);
      case 'audio':
        if (!b.fichier) return null;
        return el('div', { class: 'bloc-audio' },
          b.titre.trim() ? el('p', { class: 'titre-media', texte: b.titre }) : null,
          media(b.fichier, (src) => el('audio', { src, controls: true, preload: 'metadata', 'aria-label': b.titre || 'Son' }), ''),
          transcription(b.transcription));
      case 'video':
        if (!b.fichier) return null;
        return el('div', { class: 'bloc-video' },
          b.titre.trim() ? el('p', { class: 'titre-media', texte: b.titre }) : null,
          media(b.fichier, (src) => el('video', { src, controls: true, playsinline: true, preload: 'metadata', 'aria-label': b.titre || 'Vidéo' }), ''),
          transcription(b.transcription));
    }
  }

  /** Narration de la page : bouton Écouter / Arrêter, transcription ; automatique selon les réglages */
  function narration(pg: Page, moi: number): HTMLElement | null {
    const id = pg.narration.fichier;
    if (!id) return null;
    const lecteur = el('audio', { preload: 'auto', class: 'narration-audio' });
    const libelle = el('span', { texte: 'Écouter la page' });
    const b = el('button', { type: 'button', class: 'bouton-narration', 'aria-pressed': 'false' }, icone('son'), libelle);
    const majBouton = () => {
      const enCours = !lecteur.paused && !lecteur.ended;
      libelle.textContent = enCours ? 'Arrêter la lecture' : 'Écouter la page';
      b.setAttribute('aria-pressed', String(enCours));
    };
    surIllisible(lecteur, (message) => {
      b.replaceWith(message);
      // lecture enchaînée : la page reste ouverte, le lecteur continue avec Suite
      narrationEnAttente.lancer = null;
    });
    lecteur.addEventListener('play', majBouton);
    lecteur.addEventListener('pause', majBouton);
    lecteur.addEventListener('ended', () => {
      majBouton();
      if (h.lecture.enchainee && moi === jeton && position <= total) aller(position + 1);
    });
    b.addEventListener('click', () => {
      deverrouillerAudio();
      if (lecteur.paused) lecteur.play().catch(() => undefined);
      else lecteur.pause();
    });
    adresse(id).then((src) => {
      if (!src || moi !== jeton) return;
      lecteur.src = src;
      if (h.lecture.narrationAuto) narrationEnAttente.lancer = () => { lecteur.play().catch(() => undefined); };
      if (narrationEnAttente.prete) narrationEnAttente.lancer?.();
    });
    return el('div', { class: 'narration' }, b, lecteur, transcription(pg.narration.transcription, 'Texte lu'));
  }
  /** narration à lancer une fois la transition jouée */
  const narrationEnAttente: { lancer: (() => void) | null; prete: boolean } = { lancer: null, prete: false };
  const lancerNarration = () => narrationEnAttente.lancer?.();

  function ecranCouverture(): HTMLElement {
    const credits = lignesCredits(h);
    const memoire = el('div', { class: 'reprise' });
    options.memoire?.lire().then((page) => {
      if (page && page >= 1 && page <= total && position === 0) {
        memoire.replaceChildren(el('button', { type: 'button', class: 'secondaire' }, `Reprendre à la page ${page}`));
        memoire.querySelector('button')!.addEventListener('click', () => { deverrouillerAudio(); aller(page); });
      }
    }).catch(() => undefined);
    const commencer = el('button', { type: 'button', class: 'principal commencer' }, icone('livre'), el('span', { texte: total ? 'Commencer la lecture' : 'Histoire sans page' }));
    commencer.disabled = total === 0;
    commencer.addEventListener('click', () => { deverrouillerAudio(); aller(1); });
    return el('article', { class: 'ecran couverture', 'aria-labelledby': 'titre-histoire' },
      h.couverture.fichier ? el('figure', { class: 'image-couverture' }, media(h.couverture.fichier, (src) => el('img', { src, alt: h.couverture.alt }), '')) : null,
      el('div', { class: 'texte-couverture' },
        el('h1', { id: 'titre-histoire', tabindex: '-1', texte: h.titre || 'Histoire sans titre' }),
        h.sousTitre.trim() ? el('p', { class: 'sous-titre', texte: h.sousTitre }) : null,
        credits.length ? el('dl', { class: 'credits' }, ...credits.flatMap(([role, noms]) => [el('dt', { texte: role }), el('dd', { texte: noms })])) : null,
        h.age.trim() ? el('p', { class: 'age', texte: `À partir de ${h.age.trim()}` }) : null,
        h.resume.trim() ? el('div', { class: 'resume' }, ...blocTexte(h.resume)) : null,
        el('div', { class: 'actions-couverture' }, commencer, memoire)));
  }

  function ecranPage(n: number, moi: number): HTMLElement {
    const pg = h.pages[n - 1];
    const titre = pg.titre.trim();
    const blocs = [...pg.blocs];
    let fondImage: HTMLElement | null = null;
    if (pg.mise === 'illustration') {
      const i = blocs.findIndex((b) => b.type === 'image' && b.fichier);
      if (i >= 0) fondImage = bloc(blocs.splice(i, 1)[0], true);
    }
    const contenus = noeuds(...blocs.map((b) => bloc(b)));
    return el('article', { class: `ecran page mise-${fondImage ? 'illustration' : 'flux'}`, 'aria-label': `Page ${n} sur ${total}` },
      fondImage,
      el('div', { class: 'contenu-page' },
        titre ? el('h1', { class: 'titre-page', tabindex: '-1', texte: titre }) : el('h1', { class: 'visuellement-cache', tabindex: '-1', texte: `Page ${n}` }),
        narration(pg, moi),
        ...contenus,
        !contenus.length && !pg.narration.fichier ? el('p', { class: 'discret', texte: 'Page vide.' }) : null));
  }

  function ecranFin(): HTMLElement {
    const credits = lignesCredits(h);
    const relire = el('button', { type: 'button', class: 'principal' }, icone('livre'), 'Relire depuis le début');
    relire.addEventListener('click', () => { deverrouillerAudio(); aller(1); });
    const couverture = el('button', { type: 'button', class: 'secondaire' }, 'Revenir à la couverture');
    couverture.addEventListener('click', () => aller(0));
    return el('article', { class: 'ecran fin', 'aria-labelledby': 'titre-fin' },
      el('h1', { id: 'titre-fin', class: 'mot-fin', tabindex: '-1', texte: 'Fin' }),
      el('p', { class: 'titre-rappel', texte: h.titre }),
      credits.length ? el('dl', { class: 'credits' }, ...credits.flatMap(([role, noms]) => [el('dt', { texte: role }), el('dd', { texte: noms })])) : null,
      el('div', { class: 'actions-fin' }, relire, couverture));
  }

  async function aller(cible: number): Promise<void> {
    if (arrete) return;
    cible = Math.max(0, Math.min(fin, cible));
    if (cible === position || (cible > 0 && total === 0)) return;
    const arriere = cible < position;
    const premier = position < 0;
    arreterMedias();
    fermerSommaire();
    const moi = ++jeton;
    position = cible;
    narrationEnAttente.lancer = null;
    narrationEnAttente.prete = false;
    if (position >= 1 && position <= total) vues.add(position);
    // son de transition avant la page (pas à l'ouverture du livre)
    const pageCible = position >= 1 && position <= total ? h.pages[position - 1] : null;
    const t = pageCible ? transitionDe(h, pageCible) : h.lecture.transition;
    const ecran = position === 0 ? ecranCouverture() : position === fin ? ecranFin() : ecranPage(position, moi);
    majNavigation();
    majBarre();
    options.resultat?.(lecture(position, total, vues));
    if (position >= 1 && position <= total) options.memoire?.ecrire(position);
    else if (position === fin) options.memoire?.ecrire(0);
    if (!premier && t.son !== 'aucun') {
      scene.classList.add('en-transition');
      await jouerSon(t.son, t.son === 'perso' && t.fichier ? await adresse(t.fichier) : null);
      scene.classList.remove('en-transition');
      if (moi !== jeton) return;
    }
    const effet = premier ? null : classeEffet(t.visuel, arriere);
    if (effet) {
      ecran.classList.add(...effet.split(' '));
      setTimeout(() => ecran.classList.remove(...effet.split(' ')), DUREE_EFFET + 50);
    }
    scene.replaceChildren(ecran);
    racine.scrollIntoView?.({ block: 'start' });
    annonce.textContent = position === 0 ? 'Couverture' : position === fin ? 'Fin de l\'histoire' : `Page ${position} sur ${total}`;
    if (!premier) (ecran.querySelector<HTMLElement>('h1, h2') ?? ecran).focus?.({ preventScroll: true });
    narrationEnAttente.prete = true;
    // la narration a pu être prête pendant la transition (adresse reçue entre-temps)
    lancerNarration();
  }

  function majNavigation(): void {
    navigation.hidden = position === 0;
    boutonPrecedent.disabled = position <= 0;
    boutonSuite.hidden = position >= fin;
    rang.textContent = position >= 1 && position <= total ? `${position} / ${total}` : position === fin ? 'Fin' : '';
    boutonSuite.querySelector('span')!.textContent = position === total ? 'Fin' : 'Suite';
  }

  /* Sommaire : fenêtre modale, le reste du livre inerte */
  let sommaire: HTMLElement | null = null;
  let retourFocus: HTMLElement | null = null;
  function ouvrirSommaire(): void {
    if (sommaireOuvert) return;
    sommaireOuvert = true;
    retourFocus = document.activeElement as HTMLElement | null;
    const entree = (cible: number, libelle: string, detail?: string) => {
      const b = el('button', { type: 'button', class: cible === position ? 'courante' : undefined, 'aria-current': cible === position ? 'page' : undefined },
        el('span', { class: 'sommaire-libelle', texte: libelle }), detail ? el('span', { class: 'sommaire-detail', texte: detail }) : null);
      b.addEventListener('click', () => { deverrouillerAudio(); aller(cible); });
      return el('li', {}, b);
    };
    const fermer = el('button', { type: 'button', class: 'fermer', 'aria-label': 'Fermer le sommaire' }, icone('fermer'));
    fermer.addEventListener('click', fermerSommaire);
    sommaire = el('div', { class: 'fenetre-sommaire', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'titre-sommaire' },
      el('div', { class: 'fenetre-entete' }, el('h2', { id: 'titre-sommaire', texte: 'Sommaire' }), fermer),
      el('ol', { class: 'liste-sommaire' },
        entree(0, 'Couverture'),
        ...h.pages.map((pg, i) => entree(i + 1, `${i + 1}. ${titrePage(pg, i)}`)),
        entree(fin, 'Fin')));
    sommaire.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); fermerSommaire(); } });
    fond.inert = true;
    racine.append(sommaire);
    (sommaire.querySelector<HTMLElement>('[aria-current="page"]') ?? fermer).focus();
    majBarre();
  }
  function fermerSommaire(): void {
    if (!sommaireOuvert) return;
    sommaireOuvert = false;
    sommaire?.remove();
    sommaire = null;
    fond.inert = false;
    if (retourFocus?.isConnected) retourFocus.focus({ preventScroll: true });
    majBarre();
  }

  /* Clavier et glissement du doigt */
  const touche = (e: KeyboardEvent) => {
    if (arrete || sommaireOuvert || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const cible = e.target as HTMLElement;
    // flèches lues dans tout le document du joueur, mais pas dans l'éditeur hors du livre
    if (!(cible === document.body || cible === document.documentElement || racine.contains(cible))) return;
    if (cible.closest('input, textarea, select, audio, video, [contenteditable]')) return;
    if (e.key === 'ArrowRight' && position < fin) { e.preventDefault(); deverrouillerAudio(); aller(position + 1); }
    if (e.key === 'ArrowLeft' && position > 0) { e.preventDefault(); deverrouillerAudio(); aller(position - 1); }
  };
  document.addEventListener('keydown', touche);
  let depart: { x: number; y: number } | null = null;
  scene.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') depart = { x: e.clientX, y: e.clientY }; });
  scene.addEventListener('pointerup', (e) => {
    if (!depart) return;
    const dx = e.clientX - depart.x;
    const dy = e.clientY - depart.y;
    depart = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      deverrouillerAudio();
      aller(position + (dx < 0 ? 1 : -1));
    }
  });
  scene.addEventListener('pointercancel', () => { depart = null; });

  aller(Math.max(0, Math.min(fin, options.depart ?? 0)));

  return {
    aller,
    position: () => position,
    arreter: () => {
      arreterMedias();
      arrete = true;
      jeton++;
      document.removeEventListener('keydown', touche);
    },
  };
}
