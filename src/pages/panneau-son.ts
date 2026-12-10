import { convertir, dureeSon, encodagePossible } from '../audio/conversion.js';
import {
  dureeLisible, ecart, formatSon, MEDIA_MAXIMUM, NOM_FORMAT, poidsEstime, poidsLisible, REGLAGES, reglages, type FormatConversion, type ReglageSon,
} from '../audio/poids.js';
import { bouton, el, expliquer, noeuds } from '../commun.js';

/**
 * Panneau de conversion d'un son : format et poids du fichier choisi, poids estimé en AAC (.m4a) pour chaque réglage,
 * conversion dans le navigateur, puis poids obtenu ; l'auteur choisit le fichier à déposer. Sans encodeur AAC, la
 * conversion se fait en Opus (.webm), avec ses poids estimés et la mise en garde sur les anciens iPhone et iPad. Rend
 * le fichier choisi, ou null si l'auteur abandonne.
 */
export function panneauSon(fichier: File, sortie: HTMLElement): Promise<Blob | null> {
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
