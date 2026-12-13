/**
 * Modèle d'une histoire de la Boîte à histoires : couverture et crédits, pages faites de blocs (texte, image, son,
 * vidéo), narration de chaque page, réglages de lecture (transition entre les pages, narration automatique, lecture
 * enchaînée) et d'interface (thème, taille du texte). Tout contenu lu (projet, histoire publiée) passe par normaliser :
 * remis au modèle, sans champ inconnu, longueurs bornées.
 */

export const MODELE = 'boite-a-histoires/1';

export const LIMITES = {
  pages: 120,
  blocs: 12,
  court: 200,
  texte: 6000,
  personnes: 12,
  transcription: 6000,
};

/** Identifiant d'un fichier déposé dans Pégase (ULID) : le Core les reconnaît dans le contenu publié (hors ligne) */
export const FICHIER = /^[0-9A-HJKMNP-TV-Z]{26}$/;

export type TypeBloc = 'texte' | 'image' | 'audio' | 'video';

export interface BlocTexte { id: string; type: 'texte'; texte: string }
export interface BlocImage { id: string; type: 'image'; fichier: string | null; alt: string; legende: string }
export interface BlocAudio { id: string; type: 'audio'; fichier: string | null; titre: string; transcription: string }
export interface BlocVideo { id: string; type: 'video'; fichier: string | null; titre: string; transcription: string }
export type Bloc = BlocTexte | BlocImage | BlocAudio | BlocVideo;

/** Mise en page : blocs les uns sous les autres, ou première image en pleine page et textes en bandeau */
export type MiseEnPage = 'flux' | 'illustration';

export type SonTransition = 'aucun' | 'page' | 'carillon' | 'clochette' | 'perso';
export type VisuelTransition = 'aucun' | 'page' | 'fondu' | 'glissement';

export interface Transition {
  son: SonTransition;
  /** son déposé par l'auteur (son « perso ») */
  fichier: string | null;
  visuel: VisuelTransition;
}

export interface Narration {
  fichier: string | null;
  transcription: string;
}

export interface Page {
  id: string;
  /** titre facultatif, montré dans le sommaire */
  titre: string;
  mise: MiseEnPage;
  blocs: Bloc[];
  narration: Narration;
  /** transition avant cette page : null, celle de l'histoire */
  transition: Transition | null;
}

export interface Credits {
  auteurs: string[];
  illustrateurs: string[];
  voix: string[];
  editeur: string;
  collection: string;
}

export type Taille = 'normale' | 'grande' | 'tres-grande';

export interface Histoire {
  modele: typeof MODELE;
  titre: string;
  sousTitre: string;
  resume: string;
  age: string;
  couverture: { fichier: string | null; alt: string };
  credits: Credits;
  pages: Page[];
  interface: { theme: number; taille: Taille };
  lecture: {
    transition: Transition;
    /** narration lancée à l'ouverture de chaque page (sinon bouton « Écouter ») */
    narrationAuto: boolean;
    /** page suivante ouverte seule à la fin de la narration */
    enchainee: boolean;
  };
  /** l'auteur détient les droits sur les textes, images, sons et vidéos (exigé pour publier) */
  droits: boolean;
}

export const SONS: ReadonlyArray<readonly [SonTransition, string]> = [
  ['aucun', 'Aucun son'], ['page', 'Page qui tourne'], ['carillon', 'Carillon'], ['clochette', 'Clochette'], ['perso', 'Son déposé'],
];
export const VISUELS: ReadonlyArray<readonly [VisuelTransition, string]> = [
  ['aucun', 'Aucun effet'], ['page', 'Page qui tourne'], ['fondu', 'Fondu'], ['glissement', 'Glissement'],
];
export const TAILLES: ReadonlyArray<readonly [Taille, string]> = [['normale', 'Normale'], ['grande', 'Grande'], ['tres-grande', 'Très grande']];
export const MISES: ReadonlyArray<readonly [MiseEnPage, string]> = [
  ['flux', 'Blocs les uns sous les autres'], ['illustration', 'Image en pleine page, texte en bandeau'],
];

/** Thèmes modernes de l'ExpressLab (101 à 108) : couleurs, police de l'appareil, arrondis ; contrastes de 4,5:1 au moins */
export interface Theme {
  nom: string;
  bandeau: string;
  bandeauTexte: string;
  fond: string;
  fondDegrade: string;
  texte: string;
  carte: string;
  discret: string;
  bordure: string;
  bouton: string;
  boutonTexte: string;
  police: 'inter' | 'serif' | 'arrondie';
  arrondi: number;
}
export const THEMES: Record<number, Theme> = {
  101: { nom: 'Ardoise', bandeau: '0F172A', bandeauTexte: 'FFFFFF', fond: 'F1F5F9', fondDegrade: 'E2E8F0', texte: '0F172A', carte: 'FFFFFF', discret: '475569', bordure: 'CBD5E1', bouton: '4F46E5', boutonTexte: 'FFFFFF', police: 'inter', arrondi: 14 },
  102: { nom: 'Lagon', bandeau: '155E75', bandeauTexte: 'FFFFFF', fond: 'ECFEFF', fondDegrade: 'CFFAFE', texte: '083344', carte: 'FFFFFF', discret: '155E75', bordure: 'A5F3FC', bouton: '0E7490', boutonTexte: 'FFFFFF', police: 'arrondie', arrondi: 18 },
  103: { nom: 'Corail', bandeau: '9F1239', bandeauTexte: 'FFFFFF', fond: 'FFF7ED', fondDegrade: 'FFE4E6', texte: '431407', carte: 'FFFFFF', discret: '9A3412', bordure: 'FED7AA', bouton: 'BE123C', boutonTexte: 'FFFFFF', police: 'inter', arrondi: 16 },
  104: { nom: 'Forêt', bandeau: '14532D', bandeauTexte: 'FFFFFF', fond: 'F0FDF4', fondDegrade: 'DCFCE7', texte: '052E16', carte: 'FFFFFF', discret: '3F6212', bordure: 'BBF7D0', bouton: '15803D', boutonTexte: 'FFFFFF', police: 'serif', arrondi: 10 },
  105: { nom: 'Minuit', bandeau: '020617', bandeauTexte: 'FFFFFF', fond: '0F172A', fondDegrade: '1E1B4B', texte: 'F1F5F9', carte: 'F8FAFC', discret: '475569', bordure: 'CBD5E1', bouton: '4338CA', boutonTexte: 'FFFFFF', police: 'inter', arrondi: 18 },
  106: { nom: 'Lavande', bandeau: '5B21B6', bandeauTexte: 'FFFFFF', fond: 'FAF5FF', fondDegrade: 'EDE9FE', texte: '2E1065', carte: 'FFFFFF', discret: '6B21A8', bordure: 'DDD6FE', bouton: '6D28D9', boutonTexte: 'FFFFFF', police: 'arrondie', arrondi: 22 },
  107: { nom: 'Éditorial', bandeau: '1C1917', bandeauTexte: 'FAFAF9', fond: 'FAF7F2', fondDegrade: 'FAF7F2', texte: '1C1917', carte: 'FFFFFF', discret: '57534E', bordure: 'E7E5E4', bouton: '9A3412', boutonTexte: 'FFFFFF', police: 'serif', arrondi: 4 },
  108: { nom: 'Pop', bandeau: '3730A3', bandeauTexte: 'FFFFFF', fond: 'FEFCE8', fondDegrade: 'FCE7F3', texte: '1E1B4B', carte: 'FFFFFF', discret: '6B21A8', bordure: 'F5D0FE', bouton: 'BE185D', boutonTexte: 'FFFFFF', police: 'arrondie', arrondi: 20 },
};
export const THEME_DEFAUT = 107;

/** Familles de polices : celles de l'appareil (rien à télécharger, fonctionne hors ligne) */
export const POLICES: Record<Theme['police'], string> = {
  inter: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  serif: '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Noto Serif", serif',
  arrondie: 'ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", "Quicksand", system-ui, sans-serif',
};

let compteur = 0;
/** Identifiant court, unique dans l'histoire */
export function identifiant(prefixe = 'p'): string {
  compteur = (compteur + 1) % 1296;
  return prefixe + Date.now().toString(36).slice(-5) + compteur.toString(36).padStart(2, '0') + Math.floor(Math.random() * 1296).toString(36);
}

export function transitionDefaut(): Transition {
  return { son: 'aucun', fichier: null, visuel: 'page' };
}

export function nouveauBloc(type: TypeBloc): Bloc {
  const id = identifiant('b');
  switch (type) {
    case 'texte': return { id, type, texte: '' };
    case 'image': return { id, type, fichier: null, alt: '', legende: '' };
    case 'audio': return { id, type, fichier: null, titre: '', transcription: '' };
    case 'video': return { id, type, fichier: null, titre: '', transcription: '' };
  }
}

export function nouvellePage(): Page {
  return { id: identifiant('p'), titre: '', mise: 'flux', blocs: [nouveauBloc('image'), nouveauBloc('texte')], narration: { fichier: null, transcription: '' }, transition: null };
}

export function nouvelleHistoire(titre = ''): Histoire {
  return {
    modele: MODELE, titre, sousTitre: '', resume: '', age: '',
    couverture: { fichier: null, alt: '' },
    credits: { auteurs: [], illustrateurs: [], voix: [], editeur: '', collection: '' },
    pages: [nouvellePage()],
    interface: { theme: THEME_DEFAUT, taille: 'normale' },
    lecture: { transition: transitionDefaut(), narrationAuto: true, enchainee: false },
    droits: false,
  };
}

/* Normalisation */

const objet = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const tableau = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const texte = (v: unknown, longueur: number): string => (typeof v === 'string' ? v.slice(0, longueur) : '');
const fichier = (v: unknown): string | null => (typeof v === 'string' && FICHIER.test(v) ? v : null);
const ident = (v: unknown, prefixe: string): string => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : identifiant(prefixe));
function choix<T extends string>(v: unknown, permis: ReadonlyArray<readonly [T, string]>, defaut: T): T {
  return permis.some(([x]) => x === v) ? v as T : defaut;
}
const noms = (v: unknown): string[] => tableau(v).map((n) => texte(n, LIMITES.court).trim()).filter(Boolean).slice(0, LIMITES.personnes);

function transition(v: unknown): Transition {
  const t = objet(v);
  const son = choix(t.son, SONS, 'aucun');
  const f = fichier(t.fichier);
  return { son: son === 'perso' && !f ? 'aucun' : son, fichier: f, visuel: choix(t.visuel, VISUELS, 'aucun') };
}

function bloc(v: unknown): Bloc | null {
  const b = objet(v);
  const id = ident(b.id, 'b');
  switch (b.type) {
    case 'texte': return { id, type: 'texte', texte: texte(b.texte, LIMITES.texte) };
    case 'image': return { id, type: 'image', fichier: fichier(b.fichier), alt: texte(b.alt, LIMITES.court * 2), legende: texte(b.legende, LIMITES.court * 2) };
    case 'audio':
    case 'video': return { id, type: b.type, fichier: fichier(b.fichier), titre: texte(b.titre, LIMITES.court), transcription: texte(b.transcription, LIMITES.transcription) };
    default: return null;
  }
}

function page(v: unknown): Page {
  const pg = objet(v);
  const n = objet(pg.narration);
  return {
    id: ident(pg.id, 'p'),
    titre: texte(pg.titre, LIMITES.court),
    mise: choix(pg.mise, MISES, 'flux'),
    blocs: tableau(pg.blocs).map(bloc).filter((b): b is Bloc => b !== null).slice(0, LIMITES.blocs),
    narration: { fichier: fichier(n.fichier), transcription: texte(n.transcription, LIMITES.transcription) },
    transition: pg.transition && typeof pg.transition === 'object' ? transition(pg.transition) : null,
  };
}

export function normaliser(brut: unknown): Histoire {
  const h = objet(brut);
  const c = objet(h.couverture);
  const cr = objet(h.credits);
  const i = objet(h.interface);
  const l = objet(h.lecture);
  const theme = Number(i.theme);
  const pages = tableau(h.pages).map(page).slice(0, LIMITES.pages);
  // identifiants uniques (copie de pages, contenu importé)
  const vus = new Set<string>();
  for (const pg of pages) {
    if (vus.has(pg.id)) pg.id = identifiant('p');
    vus.add(pg.id);
  }
  return {
    modele: MODELE,
    titre: texte(h.titre, LIMITES.court),
    sousTitre: texte(h.sousTitre, LIMITES.court),
    resume: texte(h.resume, LIMITES.texte / 4),
    age: texte(h.age, 40),
    couverture: { fichier: fichier(c.fichier), alt: texte(c.alt, LIMITES.court * 2) },
    credits: { auteurs: noms(cr.auteurs), illustrateurs: noms(cr.illustrateurs), voix: noms(cr.voix), editeur: texte(cr.editeur, LIMITES.court), collection: texte(cr.collection, LIMITES.court) },
    pages,
    interface: { theme: THEMES[theme] ? theme : THEME_DEFAUT, taille: choix(i.taille, TAILLES, 'normale') },
    lecture: {
      transition: l.transition && typeof l.transition === 'object' ? transition(l.transition) : transitionDefaut(),
      narrationAuto: l.narrationAuto !== false,
      enchainee: l.enchainee === true,
    },
    droits: h.droits === true,
  };
}

/** Transition jouée avant une page : la sienne, sinon celle de l'histoire */
export function transitionDe(h: Histoire, pg: Page): Transition {
  return pg.transition ?? h.lecture.transition;
}

/** Noms en liste lisible : « A », « A et B », « A, B et C » */
export function enListe(noms: string[]): string {
  if (noms.length <= 1) return noms[0] ?? '';
  return `${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}`;
}

/** Lignes des crédits, dans l'ordre d'une couverture d'album */
export function lignesCredits(h: Histoire): Array<[string, string]> {
  const c = h.credits;
  const lignes: Array<[string, string]> = [];
  if (c.auteurs.length) lignes.push([c.auteurs.length > 1 ? 'Textes' : 'Texte', enListe(c.auteurs)]);
  if (c.illustrateurs.length) lignes.push(['Illustrations', enListe(c.illustrateurs)]);
  if (c.voix.length) lignes.push(['Voix', enListe(c.voix)]);
  if (c.editeur) lignes.push(['Éditeur', c.editeur]);
  if (c.collection) lignes.push(['Collection', c.collection]);
  return lignes;
}

/** Titre d'une page pour le sommaire et l'éditeur : son titre, sinon le début de son premier texte */
export function titrePage(pg: Page, rang: number, longueur = 60): string {
  if (pg.titre.trim()) return pg.titre.trim();
  const t = pg.blocs.find((b): b is BlocTexte => b.type === 'texte' && b.texte.trim() !== '')?.texte.replace(/\*+/g, '').replace(/\s+/g, ' ').trim();
  if (t) return t.length > longueur ? `${t.slice(0, longueur - 1)}…` : t;
  return `Page ${rang + 1}`;
}

/** Fichiers cités par l'histoire (couverture, blocs, narrations, sons de transition) */
export function fichiersCites(h: Histoire): string[] {
  const ids = new Set<string>();
  const ajouter = (id: string | null) => { if (id) ids.add(id); };
  ajouter(h.couverture.fichier);
  ajouter(h.lecture.transition.son === 'perso' ? h.lecture.transition.fichier : null);
  for (const pg of h.pages) {
    for (const b of pg.blocs) if (b.type !== 'texte') ajouter(b.fichier);
    ajouter(pg.narration.fichier);
    ajouter(pg.transition?.son === 'perso' ? pg.transition.fichier : null);
  }
  return [...ids];
}

/**
 * Usages de chaque fichier dans l'histoire, pour la médiathèque : « Couverture », « Page 2 : image », « Page 3 :
 * narration », « Transition entre les pages », « Page 4 : transition »…
 */
export function usagesFichiers(h: Histoire): Map<string, string[]> {
  const usages = new Map<string, string[]>();
  const ajouter = (id: string | null, usage: string) => {
    if (!id) return;
    const liste = usages.get(id) ?? [];
    if (!liste.includes(usage)) liste.push(usage);
    usages.set(id, liste);
  };
  ajouter(h.couverture.fichier, 'Couverture');
  if (h.lecture.transition.son === 'perso') ajouter(h.lecture.transition.fichier, 'Transition entre les pages');
  h.pages.forEach((pg, rang) => {
    const n = `Page ${rang + 1}`;
    for (const b of pg.blocs) if (b.type !== 'texte') ajouter(b.fichier, `${n} : ${b.type === 'image' ? 'image' : b.type === 'audio' ? 'son' : 'vidéo'}`);
    ajouter(pg.narration.fichier, `${n} : narration`);
    if (pg.transition?.son === 'perso') ajouter(pg.transition.fichier, `${n} : transition`);
  });
  return usages;
}

/** Remplace un fichier par un autre partout dans l'histoire (son allégé) ; rend le nombre de remplacements */
export function remplacerFichier(h: Histoire, ancien: string, nouveau: string): number {
  let n = 0;
  const remplacer = <T extends { fichier: string | null }>(o: T) => {
    if (o.fichier === ancien) {
      o.fichier = nouveau;
      n++;
    }
  };
  remplacer(h.couverture);
  remplacer(h.lecture.transition);
  for (const pg of h.pages) {
    for (const b of pg.blocs) if (b.type !== 'texte') remplacer(b);
    remplacer(pg.narration);
    if (pg.transition) remplacer(pg.transition);
  }
  return n;
}

/** Ce qui empêche de publier */
export function problemesPublication(h: Histoire): string[] {
  const resultat: string[] = [];
  if (!h.titre.trim()) resultat.push('Donnez un titre à l\'histoire (partie Couverture).');
  if (!h.pages.length) resultat.push('Ajoutez au moins une page.');
  if (!h.droits) resultat.push('Cochez « Je détiens les droits » dans la partie Publication.');
  return resultat;
}

/** Conseils, qui n'empêchent pas de publier : accessibilité, pages vides, crédits */
export function conseils(h: Histoire): string[] {
  const resultat: string[] = [];
  if (!h.couverture.fichier) resultat.push('La couverture n\'a pas d\'image : elle sert aussi de vignette dans PégaseLab.');
  else if (!h.couverture.alt.trim()) resultat.push('Décrivez l\'image de couverture (texte alternatif), pour les lecteurs d\'écran.');
  if (!h.credits.auteurs.length) resultat.push('Indiquez les auteurs du texte (partie Crédits).');
  h.pages.forEach((pg, rang) => {
    const n = rang + 1;
    if (!pg.blocs.length && !pg.narration.fichier) resultat.push(`La page ${n} est vide.`);
    for (const b of pg.blocs) {
      if (b.type !== 'texte' && !b.fichier) resultat.push(`Page ${n} : un bloc ${b.type === 'image' ? 'Image' : b.type === 'audio' ? 'Son' : 'Vidéo'} n'a pas de fichier.`);
      if (b.type === 'image' && b.fichier && !b.alt.trim()) resultat.push(`Page ${n} : décrivez l'image (texte alternatif).`);
      if ((b.type === 'audio' || b.type === 'video') && b.fichier && !b.transcription.trim()) resultat.push(`Page ${n} : ajoutez la transcription ${b.type === 'audio' ? 'du son' : 'de la vidéo'} pour les personnes sourdes ou malentendantes.`);
    }
    if (pg.narration.fichier && !pg.narration.transcription.trim() && !pg.blocs.some((b) => b.type === 'texte' && b.texte.trim())) {
      resultat.push(`Page ${n} : la narration n'a ni transcription ni texte écrit sur la page.`);
    }
  });
  return resultat;
}

/**
 * Texte d'un bloc en paragraphes ; **gras** et *italique* reconnus. Rendu en segments, construits ensuite sans
 * innerHTML.
 */
export type Segment = { texte: string; gras?: boolean; italique?: boolean };
export function paragraphes(t: string): Segment[][] {
  return t.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => {
    const segments: Segment[] = [];
    const motif = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;
    let position = 0;
    for (let m = motif.exec(p); m; m = motif.exec(p)) {
      if (m.index > position) segments.push({ texte: p.slice(position, m.index) });
      segments.push(m[1] !== undefined ? { texte: m[1], gras: true } : { texte: m[2], italique: true });
      position = m.index + m[0].length;
    }
    if (position < p.length) segments.push({ texte: p.slice(position) });
    return segments;
  });
}

/** Lecture automatique (carte NFC dans PégaseLab) : durée d'une page sans narration, en millisecondes */
export const AUTO_MINIMUM = 8000;
export const AUTO_MAXIMUM = 30000;
/** mots lus par seconde, pour le temps de lecture du texte d'une page */
export const MOTS_PAR_SECONDE = 3;

/**
 * Durée d'affichage d'une page sans narration en lecture automatique : 8 s, plus le temps de lire son texte (titre,
 * blocs de texte, légendes, environ 3 mots par seconde), 30 s au plus
 */
export function dureeAutomatique(pg: Page): number {
  const textes = [pg.titre, ...pg.blocs.map((b) => (b.type === 'texte' ? b.texte : b.type === 'image' ? b.legende : ''))];
  const mots = textes.join(' ').split(/\s+/).filter((mot) => /[\p{L}\p{N}]/u.test(mot)).length;
  return Math.min(AUTO_MAXIMUM, Math.round(AUTO_MINIMUM + (mots / MOTS_PAR_SECONDE) * 1000));
}
