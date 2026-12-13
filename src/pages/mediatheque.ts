import { ErreurPegase, type Fichier } from '@pegase/extension-sdk';
import { MEDIA_MAXIMUM, poidsLisible } from '../poids.js';
import { bouton, el, expliquer, noeuds, p } from '../commun.js';
import { fichiersCites, normaliser, remplacerFichier, usagesFichiers, type Histoire } from '../modele.js';

/**
 * Médiathèque d'une histoire : réunit la médiathèque de l'escape (Escape Place) et le poids du parcours (jeu de piste).
 *
 * - Poids de l'histoire téléchargée par les lecteurs : total des fichiers utilisés, répartition par nature (images,
 *   sons, vidéos), place utilisée par le compte et son quota.
 * - Fichiers de l'histoire, du plus lourd au plus léger : ceux qu'elle utilise (et où) et ceux qui y ont été déposés,
 *   filtre par nature, fichiers lourds signalés. Un son s'allège (conversion AAC ou Opus, remplacé partout dans
 *   l'histoire) ; un fichier non utilisé se retire de l'histoire (il reste dans le compte) ou se supprime.
 * - Dépôt de plusieurs fichiers, avec la conversion proposée pour chaque son ; ajout des fichiers des autres histoires.
 *
 * Les fichiers déposés mais pas encore utilisés sont gardés dans le stockage privé (collection « medias ») et non dans
 * l'histoire : tout fichier cité par le contenu publié serait téléchargé avec elle sur les appareils.
 */

type Nature = 'image' | 'audio' | 'video';
const NATURES: ReadonlyArray<[Nature, string, string]> = [
  ['image', 'Images', '#3E4784'], ['audio', 'Sons', '#0E7090'], ['video', 'Vidéos', '#B54708'],
];
const ACCEPTE = 'image/png,image/jpeg,image/webp,image/gif,audio/*,.m4a,.mp3,.wav,.webm,.ogg,.flac,.aac,.aif,.aiff,video/mp4,video/webm,video/quicktime,.mp4,.m4v,.mov';
const SOUS_TYPES: Record<string, string> = {
  'image/png': 'PNG', 'image/jpeg': 'JPEG', 'audio/mpeg': 'MP3', 'audio/mp4': 'M4A (AAC)', 'audio/webm': 'WebM (Opus)',
  'audio/wav': 'WAV', 'video/mp4': 'MP4', 'video/webm': 'WebM',
};
/** Fichier lourd : signalé, à alléger (comme la page Poids du jeu de piste) */
export const LOURD = 5_000_000;
/** Fichiers affichés avant « Afficher les n fichiers » */
const PREMIERS = 10;

export function natureDe(f: Fichier): Nature | null {
  const n = f.nature ?? f.type.split('/')[0];
  return n === 'image' || n === 'audio' || n === 'video' ? n : null;
}

function typeLisible(f: Fichier): string {
  const nature = natureDe(f);
  const base = nature === 'image' ? 'Image' : nature === 'audio' ? 'Son' : nature === 'video' ? 'Vidéo' : 'Fichier';
  const sous = SOUS_TYPES[f.type];
  const dimensions = f.largeur && f.hauteur ? `, ${f.largeur}×${f.hauteur}` : '';
  return sous ? `${base} (${sous}${dimensions})` : base;
}

const nomDe = (f: Fichier) => f.nom || `${{ image: 'Image', audio: 'Son', video: 'Vidéo' }[natureDe(f) ?? 'image']} du ${f.cree ? new Date(f.cree).toLocaleDateString('fr-FR') : '—'}`;
const pourcent = (x: number) => `${x.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;

/** Fichiers déposés pour une histoire sans y être encore utilisés : stockage privé, une clé par histoire */
export interface Rattaches {
  ids: Set<string>;
  rattacher(id: string): void;
  detacher(id: string): void;
}

export async function chargerRattaches(projet: string): Promise<Rattaches> {
  const collection = p.stockage.collection<{ ids: string[] }>('medias');
  const cle = projet.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 128);
  const ids = new Set<string>();
  try {
    for (const id of (await collection.lireOuNull(cle))?.valeur.ids ?? []) ids.add(id);
  } catch {
    // stockage indisponible : liste vide, les fichiers utilisés restent visibles
  }
  let ecriture: Promise<unknown> = Promise.resolve();
  const ecrire = () => { ecriture = ecriture.then(() => collection.ecrire(cle, { ids: [...ids].slice(-500) })).catch(() => undefined); };
  return {
    ids,
    rattacher: (id) => { if (!ids.has(id)) { ids.add(id); ecrire(); } },
    detacher: (id) => { if (ids.delete(id)) ecrire(); },
  };
}

export interface OptionsMediatheque {
  histoire: Histoire;
  projet: string;
  rattaches: Rattaches;
  /** histoire modifiée (son allégé remplacé partout) */
  changer(): void;
}

export function vueMediatheque(o: OptionsMediatheque): HTMLElement {
  const { histoire: h, rattaches } = o;
  const racine = el('div', { class: 'mediatheque' });
  const statut = el('p', { class: 'statut', role: 'status' });
  const espace = el('div', { class: 'espace-compte' });
  let fichiers: Fichier[] | null = null;
  let filtre: Nature | '' = '';
  let toutAfficher = false;
  let aConfirmer: string | null = null;
  /** son dont le panneau de conversion est ouvert, et ce panneau (gardé d'un affichage à l'autre) */
  let aAlleger: string | null = null;
  let zoneAllegement: HTMLElement | null = null;
  let autresOuverts = false;

  const annoncer = (message: string, erreur = false) => {
    statut.textContent = message;
    statut.classList.toggle('alerte', erreur);
  };

  async function charger(): Promise<void> {
    try {
      fichiers = await p.fichiers.lister();
    } catch (erreur) {
      fichiers = [];
      annoncer(expliquer(erreur), true);
    }
    dessiner();
  }

  function majEspace(): void {
    p.quota().then(({ compte }) => {
      if (!compte) return espace.replaceChildren();
      const quota = compte.quota as number | null;
      const part = quota ? Math.min(100, (compte.utilise / quota) * 100) : 0;
      espace.replaceChildren(...noeuds(
        el('h2', { texte: 'Espace de votre compte' }),
        quota !== null && quota > 0 ? el('progress', { max: String(quota), value: String(Math.min(compte.utilise, quota)), 'aria-labelledby': 'espace-texte' }) : null,
        el('p', { id: 'espace-texte', texte: quota === null
          ? `${poidsLisible(compte.utilise)} utilisés dans la Boîte à histoires ; votre compte n'a pas de limite.`
          : quota === 0
            ? `${poidsLisible(compte.utilise)} utilisés : votre compte n'a pas d'espace de stockage, les dépôts sont refusés.`
            : `${poidsLisible(compte.utilise)} utilisés sur ${poidsLisible(quota)} (${pourcent(part)}), toutes vos histoires comprises.` }),
        quota !== null && quota > 0 && part >= 90
          ? el('p', { class: 'alerte', texte: 'Votre espace est presque plein : allégez les sons et les vidéos, supprimez les fichiers inutiles, ou demandez à un administrateur de l\'agrandir.' })
          : null));
    }).catch(() => espace.replaceChildren());
  }

  /** Aperçu : miniature d'une image, nature pour un son ou une vidéo */
  function apercu(f: Fichier): HTMLElement {
    const nature = natureDe(f);
    if (nature !== 'image') return el('span', { class: 'miniature miniature-texte', texte: nature === 'audio' ? 'Son' : 'Vidéo' });
    const cadre = el('span', { class: 'miniature' });
    p.fichiers.adresse(f.id).then((src) => cadre.replaceChildren(el('img', { src, alt: '' }))).catch(() => undefined);
    return cadre;
  }

  /** Dépôt de plusieurs fichiers ; pour chaque son ou vidéo, la fenêtre de conversion de Pégase (sons : 1.64.0 ; vidéos : 1.67.0) */
  const depot = el('input', { id: 'mediatheque-depot', type: 'file', multiple: true, accept: ACCEPTE, 'aria-describedby': 'mediatheque-aide' });
  depot.addEventListener('change', async () => {
    const liste = [...(depot.files ?? [])];
    depot.value = '';
    let deposes = 0;
    for (const [i, fichier] of liste.entries()) {
      const son = fichier.type.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|flac|aac|aiff?)$/i.test(fichier.name);
      const video = !son && (fichier.type.startsWith('video/') || /\.(mp4|m4v|mov|webm)$/i.test(fichier.name));
      if (!son && !video && fichier.size > MEDIA_MAXIMUM && !fichier.type.startsWith('image/')) {
        annoncer(`« ${fichier.name} » pèse ${poidsLisible(fichier.size)} : Pégase accepte ${poidsLisible(MEDIA_MAXIMUM)} au plus.`, true);
        continue;
      }
      annoncer(son || video ? `${son ? 'Son' : 'Vidéo'} ${i + 1} sur ${liste.length} : « ${fichier.name} », conversion proposée par Pégase…` : `Dépôt ${i + 1} sur ${liste.length} : « ${fichier.name} »…`);
      try {
        const depose = await p.fichiers.deposer(fichier, { alleger: son || video });
        rattaches.rattacher(depose.id);
        deposes++;
      } catch (erreur) {
        // son ou vidéo abandonné dans la fenêtre de conversion : fichier suivant
        if (erreur instanceof ErreurPegase && erreur.code === 'annule_par_utilisateur') continue;
        annoncer(`« ${fichier.name} » : ${expliquer(erreur)}`, true);
        await charger();
        return;
      }
    }
    await charger();
    majEspace();
    annoncer(deposes > 1 ? `${deposes} fichiers déposés.` : deposes === 1 ? 'Fichier déposé.' : 'Aucun fichier déposé.');
    document.getElementById('mediatheque-depot')?.focus();
  });

  /**
   * Son ou vidéo allégé : fenêtre de conversion de Pégase (sons : 1.64.0 ; vidéos : 1.67.0), dépôt, remplacement
   * partout dans l'histoire. Si l'auteur garde l'original, Pégase le dépose de nouveau : ce double est supprimé, rien ne
   * change.
   */
  async function alleger(f: Fichier, zone: HTMLElement): Promise<void> {
    try {
      annoncer(`Lecture de « ${nomDe(f)} »…`);
      const contenu = await p.fichiers.lire(f.id);
      const video = natureDe(f) === 'video';
      const media = new File([contenu], f.nom || (video ? 'video.mp4' : 'son'), { type: contenu.type || f.type });
      zone.replaceChildren(el('p', { class: 'discret', texte: 'Conversion proposée par Pégase…' }));
      annoncer('');
      const depose = await p.fichiers.deposer(media, { alleger: true });
      if (depose.id === f.id || (depose.taille === f.taille && depose.type === f.type)) {
        if (depose.id !== f.id) await p.fichiers.supprimer(depose.id).catch(() => null);
        aAlleger = null;
        dessiner();
        annoncer(`« ${nomDe(f)} » gardé tel quel.`);
        return;
      }
      const n = remplacerFichier(h, f.id, depose.id);
      rattaches.rattacher(depose.id);
      rattaches.rattacher(f.id);
      o.changer();
      aAlleger = null;
      await charger();
      majEspace();
      annoncer(`${video ? 'Vidéo allégée' : 'Son allégé'} : ${poidsLisible(depose.taille)} au lieu de ${poidsLisible(f.taille)}${n ? `, remplacé dans ${n === 1 ? 'un endroit' : `${n} endroits`} de l'histoire` : ''}. L'ancien fichier n'est plus utilisé : supprimez-le s'il ne sert pas à une autre histoire.`);
    } catch (erreur) {
      aAlleger = null;
      dessiner();
      if (!(erreur instanceof ErreurPegase && erreur.code === 'annule_par_utilisateur')) annoncer(expliquer(erreur), true);
    }
  }

  /** Confirmation de suppression : autres histoires qui utilisent le fichier */
  function confirmation(f: Fichier): HTMLElement {
    const autres = el('p', { class: 'discret', texte: 'Recherche du fichier dans vos autres histoires…' });
    p.projets.lister<Histoire>().then((projets) => {
      const noms = projets.filter((pr) => pr.id !== o.projet && fichiersCites(normaliser(pr.contenu)).includes(f.id)).map((pr) => `« ${pr.titre} »`);
      autres.replaceChildren(noms.length
        ? el('strong', { class: 'alerte', texte: `Attention : ce fichier sert aussi à ${noms.length === 1 ? 'l\'histoire' : 'vos histoires'} ${noms.join(', ')}, où il disparaîtra.` })
        : 'Il ne sert à aucune autre de vos histoires.');
    }).catch(() => autres.replaceChildren('Il disparaîtra aussi des autres histoires qui l\'utilisent.'));
    const supprimer = bouton('Supprimer le fichier', async () => {
      aConfirmer = null;
      try {
        await p.fichiers.supprimer(f.id);
        rattaches.detacher(f.id);
        await charger();
        majEspace();
        annoncer(`${nomDe(f)} : supprimé.`);
      } catch (erreur) {
        dessiner();
        annoncer(expliquer(erreur), true);
      }
    }, 'danger petit');
    const annuler = bouton('Annuler', () => { aConfirmer = null; dessiner(); document.getElementById(`supprimer-${f.id}`)?.focus(); }, 'clair petit');
    return el('div', { class: 'confirmation', role: 'group', 'aria-label': `Supprimer ${nomDe(f)}` },
      el('p', {}, el('strong', { texte: 'Supprimer définitivement ce fichier ?' })), autres, el('div', { class: 'actions' }, supprimer, annuler));
  }

  function dessiner(): void {
    const usages = usagesFichiers(h);
    const dansHistoire = new Set([...usages.keys(), ...rattaches.ids]);
    const tous = fichiers ?? [];
    const connus = new Set(tous.map((f) => f.id));
    const siens = tous.filter((f) => dansHistoire.has(f.id) && natureDe(f)).sort((a, b) => b.taille - a.taille);
    const utilises = siens.filter((f) => usages.has(f.id));
    const total = utilises.reduce((t, f) => t + f.taille, 0);
    const absents = [...usages.keys()].filter((id) => fichiers && !connus.has(id)).length;
    const part = (octets: number) => (total ? (octets / total) * 100 : 0);

    // poids de l'histoire : total, barre et table des natures (page Poids du jeu de piste)
    const parts = NATURES.map(([nature, libelle, couleur]) => {
      const liste = utilises.filter((f) => natureDe(f) === nature);
      return { nature, libelle, couleur, fichiers: liste.length, octets: liste.reduce((t, f) => t + f.taille, 0) };
    }).filter((x) => x.fichiers > 0);
    const barre = el('div', { class: 'barre-poids', 'aria-hidden': 'true' }, ...parts.map((x) => {
      const segment = el('span', { class: 'segment', title: `${x.libelle} : ${poidsLisible(x.octets)}` });
      segment.style.setProperty('--part', `${part(x.octets)}%`);
      segment.style.setProperty('--couleur', x.couleur);
      return segment;
    }));
    const pastille = (couleur: string) => {
      const s = el('span', { class: 'pastille', 'aria-hidden': 'true' });
      s.style.setProperty('--couleur', couleur);
      return s;
    };
    const poids = el('div', { class: 'poids-histoire' },
      el('h2', { texte: 'Poids de l\'histoire' }),
      fichiers === null ? el('p', { class: 'discret', texte: 'Chargement…' }) : el('p', { class: 'total' },
        el('span', { class: 'valeur', texte: poidsLisible(total) }),
        ` téléchargés par les lecteurs, en ${utilises.length} fichier${utilises.length > 1 ? 's' : ''}.`),
      ...noeuds(
        parts.length ? barre : null,
        parts.length ? el('table', { class: 'table-poids' },
          el('caption', { class: 'visuellement-cache', texte: 'Répartition du poids de l\'histoire' }),
          el('thead', {}, el('tr', {}, ...['Partie', 'Fichiers', 'Poids', 'Part'].map((t) => el('th', { scope: 'col', texte: t })))),
          el('tbody', {}, ...parts.map((x) => el('tr', {},
            el('td', {}, pastille(x.couleur), x.libelle), el('td', { texte: String(x.fichiers) }),
            el('td', { texte: poidsLisible(x.octets) }), el('td', { texte: pourcent(part(x.octets)) }))))) : null,
        absents ? el('p', { class: 'alerte', texte: `${absents === 1 ? 'Un fichier utilisé' : `${absents} fichiers utilisés`} par l'histoire ${absents === 1 ? 'n\'est' : 'ne sont'} plus dans votre compte (supprimé${absents > 1 ? 's' : ''} ou déposé${absents > 1 ? 's' : ''} par un autre compte).` }) : null));

    // liste des fichiers de l'histoire
    const filtres = siens.filter((f) => !filtre || natureDe(f) === filtre);
    const affiches = toutAfficher ? filtres : filtres.slice(0, PREMIERS);
    const lourds = siens.filter((f) => f.taille >= LOURD).length;
    const choixFiltre = el('select', { id: 'mediatheque-filtre' },
      el('option', { value: '', texte: 'Toutes' }), ...NATURES.map(([n, libelle]) => el('option', { value: n, texte: libelle })));
    choixFiltre.value = filtre;
    choixFiltre.addEventListener('change', () => { filtre = choixFiltre.value as Nature | ''; toutAfficher = false; dessiner(); });

    const lignes = affiches.flatMap((f) => {
      const ou = usages.get(f.id) ?? [];
      const utilise = ou.length > 0;
      const actions = el('div', { class: 'actions' });
      if (natureDe(f) === 'audio' || natureDe(f) === 'video') {
        const b = bouton('Alléger', () => {
          aAlleger = f.id;
          zoneAllegement = el('div', {}, el('p', { class: 'discret', texte: natureDe(f) === 'video' ? 'Lecture de la vidéo…' : 'Lecture du son…' }));
          void alleger(f, zoneAllegement);
          dessiner();
        }, 'petit secondaire', `Alléger : ${nomDe(f)}`, 'convertir');
        b.disabled = aAlleger !== null;
        actions.append(b);
      }
      if (!utilise) {
        actions.append(bouton('Retirer', () => {
          rattaches.detacher(f.id);
          dessiner();
          annoncer(`${nomDe(f)} : retiré de l'histoire. Il reste dans votre compte.`);
          document.getElementById('mediatheque-autres')?.focus();
        }, 'petit', `Retirer de l'histoire : ${nomDe(f)}`));
      }
      const supprimer = bouton('Supprimer', () => { aConfirmer = f.id; dessiner(); }, 'danger petit', `Supprimer : ${nomDe(f)}`);
      supprimer.id = `supprimer-${f.id}`;
      supprimer.disabled = utilise;
      if (utilise) supprimer.title = 'Utilisé dans l\'histoire : retirez-le d\'abord des pages';
      actions.append(supprimer);
      const ligne = el('tr', { class: f.taille >= LOURD ? 'lourd' : undefined },
        el('td', {}, apercu(f)),
        el('td', {}, el('div', { class: 'nom-fichier' },
          el('span', { class: 'nom', texte: nomDe(f) }),
          f.taille >= LOURD ? el('span', { class: 'etiquette-lourd', texte: 'lourd' }) : null,
          el('span', { class: utilise ? 'usages' : 'discret', texte: utilise ? ou.join(' · ') : 'Pas encore utilisé' }))),
        el('td', { texte: typeLisible(f) }),
        el('td', { class: 'nombre', texte: poidsLisible(f.taille) }),
        el('td', { class: 'nombre', texte: utilise ? pourcent(part(f.taille)) : '—' }),
        el('td', { texte: f.cree ? new Date(f.cree).toLocaleDateString('fr-FR') : '—' }),
        el('td', {}, actions));
      const suite: HTMLElement[] = [ligne];
      if (aConfirmer === f.id) suite.push(el('tr', { class: 'ligne-detail' }, el('td', { colspan: '7' }, confirmation(f))));
      if (aAlleger === f.id && zoneAllegement) suite.push(el('tr', { class: 'ligne-detail' }, el('td', { colspan: '7' }, zoneAllegement)));
      return suite;
    });

    const autres = tous.filter((f) => !dansHistoire.has(f.id) && natureDe(f));
    const autresFichiers = el('details', { class: 'autres-fichiers', open: autresOuverts },
      el('summary', { id: 'mediatheque-autres', texte: `Ajouter un fichier de mes autres histoires (${autres.length})` }),
      autres.length === 0 ? el('p', { class: 'discret', texte: 'Tous vos fichiers sont déjà dans cette histoire.' })
        : el('ul', { class: 'fichiers-autres', 'aria-label': 'Autres fichiers de votre compte' }, ...(autresOuverts ? autres : []).map((f) => el('li', {},
          apercu(f), el('span', { class: 'nom', texte: nomDe(f) }), el('span', { class: 'discret', texte: `${typeLisible(f)} · ${poidsLisible(f.taille)}` }),
          bouton('Ajouter', () => { rattaches.rattacher(f.id); dessiner(); annoncer(`${nomDe(f)} : ajouté à l'histoire.`); }, 'petit', `Ajouter à l'histoire : ${nomDe(f)}`)))));
    autresFichiers.addEventListener('toggle', () => {
      if (autresOuverts === autresFichiers.open) return;
      autresOuverts = autresFichiers.open;
      if (autresOuverts) dessiner();
    });

    racine.replaceChildren(...noeuds(
      poids,
      espace,
      el('h2', { texte: 'Déposer des fichiers' }),
      el('div', { class: 'champ' }, el('label', { for: 'mediatheque-depot', texte: 'Images, sons et vidéos' }), depot),
      statut,
      el('div', { class: 'entete-fichiers' },
        el('h2', { texte: `Fichiers de l'histoire (${siens.length})` }),
        el('label', { for: 'mediatheque-filtre', texte: 'Partie' }), choixFiltre,
        bouton('Actualiser', () => { void charger(); majEspace(); }, 'petit clair')),
      lourds ? el('p', { class: 'information', texte: `${lourds === 1 ? 'Un fichier pèse' : `${lourds} fichiers pèsent`} plus de ${poidsLisible(LOURD)} : allégez les sons et les vidéos, réduisez les images, pour un téléchargement plus rapide de l'histoire.` }) : null,
      fichiers === null ? el('p', { class: 'discret', texte: 'Chargement des fichiers…' })
        : siens.length === 0 ? el('p', { class: 'discret', texte: 'Aucun fichier dans cette histoire pour l\'instant.' })
          : el('div', { class: 'defilement' }, el('table', { class: 'table-fichiers' },
            el('caption', { class: 'visuellement-cache', texte: 'Fichiers de l\'histoire, du plus lourd au plus léger' }),
            el('thead', {}, el('tr', {}, ...['Aperçu', 'Fichier', 'Type', 'Poids', 'Part', 'Déposé le', 'Actions'].map((t) => el('th', { scope: 'col', texte: t })))),
            el('tbody', {}, ...lignes))),
      !toutAfficher && filtres.length > affiches.length
        ? bouton(`Afficher les ${filtres.length} fichiers`, () => { toutAfficher = true; dessiner(); }, 'secondaire petit tout-afficher') : null,
      fichiers === null ? null : autresFichiers));
  }

  dessiner();
  majEspace();
  void charger();
  return racine;
}
