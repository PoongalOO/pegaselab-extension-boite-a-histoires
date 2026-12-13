import { ErreurPegase, pegase, type Contexte } from '@pegase/extension-sdk';
import { el } from '../dom.js';
import { afficherLivre } from '../livre.js';
import { normaliser } from '../modele.js';
import type { Lecture } from '../resultats.js';

/**
 * Joueur des histoires publiées : page du joueur du portail, lecteur de Pégase et PégaseLab (histoire téléchargée, avec
 * ou sans réseau). Couverture, pages, fin ; barre d'actions de l'hôte quand il l'affiche (contexte.barre, Pégase
 * 1.61.0) : Couverture, Sommaire et le rang de la page. Page atteinte gardée sur l'appareil (joueur.etat, Pégase
 * 1.60.0) pour reprendre la lecture. Résultat anonyme à chaque page (sans pseudo) : page atteinte, pages vues, fin.
 * Envois l'un après l'autre, seul le plus récent compte (il remplace les précédents) ; refusé pour trop de requêtes
 * (debit_depasse : le joueur hors ligne du lecteur en accepte 20 par seconde, pages tournées très vite), renvoyé une
 * seconde plus tard, pour que la fin de la lecture ne soit pas perdue.
 * Lecture automatique demandée par l'hôte (contexte.lectureAutomatique : histoire lancée par une carte NFC dans
 * PégaseLab 2.27.0, SDK 0.16.0) : la lecture commence seule et passe de page en page.
 */
const ESSAIS_MAXIMUM = 5;
const ATTENTE_DEBIT = 1000;
const p = pegase();
const main = document.querySelector('main')!;
try {
  // lectureAutomatique : champ du SDK 0.16.0, lu ici aussi avec un SDK plus ancien
  const contexte: Contexte & { lectureAutomatique?: boolean } = await p.demarrer();
  p.ajusterHauteur(main);
  const parcours = await p.parcours.lire();
  const histoire = normaliser(parcours.contenu);
  if (!histoire.titre) histoire.titre = parcours.titre;
  p.titre(histoire.titre);
  let aEnvoyer: Lecture | null = null;
  let envoiEnCours = false;
  const envoyer = async () => {
    if (envoiEnCours) return;
    envoiEnCours = true;
    let essais = 0;
    while (aEnvoyer) {
      const l: Lecture = aEnvoyer;
      aEnvoyer = null;
      try {
        await p.resultats.enregistrer(l);
        essais = 0;
      } catch (erreur) {
        // trop de requêtes : renvoyé plus tard, sauf si un résultat plus récent l'a remplacé entre-temps
        if (erreur instanceof ErreurPegase && erreur.code === 'debit_depasse' && ++essais < ESSAIS_MAXIMUM) {
          aEnvoyer ??= l;
          await new Promise((fin) => setTimeout(fin, ATTENTE_DEBIT));
        }
      }
    }
    envoiEnCours = false;
  };
  afficherLivre(main, histoire, {
    automatique: contexte.lectureAutomatique === true,
    adresse: (id) => p.fichiers.adresse(id),
    barre: contexte.barre
      ? { definir: (barre) => p.joueur.barre.definir(barre), surAction: (rappel) => p.joueur.barre.surAction(rappel) }
      : null,
    resultat: (lecture) => {
      aEnvoyer = lecture;
      void envoyer();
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
