import { pegase } from '@pegase/extension-sdk';
import { el } from '../dom.js';
import { afficherLivre } from '../livre.js';
import { normaliser } from '../modele.js';

/**
 * Joueur des histoires publiées : page du joueur du portail, lecteur de Pégase et PégaseLab (histoire téléchargée, avec
 * ou sans réseau). Couverture, pages, fin ; barre d'actions de l'hôte quand il l'affiche (contexte.barre, Pégase
 * 1.61.0) : Couverture, Sommaire et le rang de la page. Page atteinte gardée sur l'appareil (joueur.etat, Pégase
 * 1.60.0) pour reprendre la lecture. Résultat anonyme à chaque page (sans pseudo) : page atteinte, pages vues, fin.
 */
const p = pegase();
const main = document.querySelector('main')!;
try {
  const contexte = await p.demarrer();
  p.ajusterHauteur(main);
  const parcours = await p.parcours.lire();
  const histoire = normaliser(parcours.contenu);
  if (!histoire.titre) histoire.titre = parcours.titre;
  p.titre(histoire.titre);
  let envoi: Promise<unknown> = Promise.resolve();
  afficherLivre(main, histoire, {
    adresse: (id) => p.fichiers.adresse(id),
    barre: contexte.barre
      ? { definir: (barre) => p.joueur.barre.definir(barre), surAction: (rappel) => p.joueur.barre.surAction(rappel) }
      : null,
    // envois l'un après l'autre : le dernier reçu est le plus récent
    resultat: (lecture) => {
      envoi = envoi.then(() => p.resultats.enregistrer(lecture)).catch(() => undefined);
    },
    memoire: {
      lire: async () => {
        const etat = await p.joueur.etat.lire<{ page?: number }>();
        return typeof etat.valeur?.page === 'number' ? etat.valeur.page : null;
      },
      ecrire: (page) => { p.joueur.etat.ecrire({ page }).catch(() => undefined); },
    },
  });
} catch {
  main.replaceChildren(el('h1', { texte: 'Histoire indisponible' }),
    el('p', { texte: 'Cette histoire ne peut pas être affichée. Vérifiez sa publication ou téléchargez-la de nouveau.' }));
}
