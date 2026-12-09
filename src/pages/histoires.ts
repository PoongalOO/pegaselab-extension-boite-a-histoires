import type { Projet } from '@pegase/extension-sdk';
import { bouton, boutonIcone, boutonSupprimer, demarrer, el, expliquer, icone, noeuds, p, principal } from '../commun.js';
import { enListe, normaliser, nouvelleHistoire, type Histoire } from '../modele.js';

/**
 * Mes histoires (carte « Boîte à histoires » du board), organisée comme la liste des parcours de l'ExpressLab : barre
 * d'actions (nouvelle histoire, nombre d'histoires), recherche, vue en cartes (couverture en vignette) ou en liste, et
 * pour chaque histoire : modifier, lire (aperçu), copier, supprimer.
 */
await demarrer();
const zone = principal();
p.titre('Boîte à histoires : mes histoires');

type Vue = 'cartes' | 'liste';
const preferences = p.stockage.collection<{ vue: Vue }>('preferences');
let vue: Vue = 'cartes';
try {
  vue = (await preferences.lireOuNull('liste'))?.valeur.vue === 'liste' ? 'liste' : 'cartes';
} catch {
  // préférences indisponibles : vue par défaut
}
let recherche = '';
let projets: Projet<Histoire>[] = [];
let message: string | null = null;
const resultats = el('div', { class: 'histoires-resultats' });

async function charger(): Promise<void> {
  try {
    projets = await p.projets.lister<Histoire>();
    projets.sort((a, b) => b.modifie.localeCompare(a.modifie));
  } catch (erreur) {
    message = expliquer(erreur);
  }
  afficher();
}

function resume(h: Histoire): string {
  return `${h.pages.length} page${h.pages.length > 1 ? 's' : ''}${h.credits.auteurs.length ? ` · ${enListe(h.credits.auteurs)}` : ''}`;
}

function actions(projet: Projet<Histoire>): HTMLElement {
  return el('div', { class: 'histoire-actions' },
    boutonIcone('modifier', `Modifier « ${projet.titre} »`, () => p.naviguer('edition', projet.id)),
    boutonIcone('oeil', `Lire « ${projet.titre} » (aperçu)`, () => p.naviguer('edition', `${projet.id}_apercu`)),
    boutonIcone('copier', `Copier « ${projet.titre} »`, async () => {
      try {
        const copie = normaliser(projet.contenu);
        copie.titre = `${copie.titre || projet.titre} (copie)`;
        copie.droits = false;
        await p.projets.creer({ titre: copie.titre, contenu: copie });
        message = `Copie créée : « ${copie.titre} ».`;
        await charger();
      } catch (erreur) {
        message = expliquer(erreur);
        afficher();
      }
    }),
    boutonSupprimer(`Supprimer « ${projet.titre} »`, async () => {
      try {
        await p.projets.supprimer(projet.id); // Pégase demande confirmation
        message = `Histoire « ${projet.titre} » supprimée.`;
        await charger();
      } catch (erreur) {
        message = expliquer(erreur);
        afficher();
      }
    }, true));
}

function code(projet: Projet<Histoire>): HTMLElement {
  const publication = projet.publication;
  return el('span', { class: 'histoire-code' }, !publication ? 'Brouillon'
    : publication.retrait ? `${publication.code} · retirée` : `${publication.code} · V${publication.version}`);
}

/** Couverture en vignette : image déposée (adresse demandée au Core), sinon icône */
function vignette(h: Histoire): HTMLElement {
  const cadre = el('span', { class: 'histoire-vignette', 'aria-hidden': 'true' }, icone('livre'));
  if (h.couverture.fichier) {
    p.fichiers.adresse(h.couverture.fichier).then((src) => {
      cadre.replaceChildren(el('img', { src, alt: '' }));
    }).catch(() => undefined);
  }
  return cadre;
}

function carte(projet: Projet<Histoire>): HTMLElement {
  const h = normaliser(projet.contenu);
  const ouvrir = el('button', { type: 'button', class: 'histoire-couverture', 'aria-label': `Modifier « ${projet.titre} »` },
    vignette(h),
    projet.publication && !projet.publication.retrait ? el('span', { class: 'histoire-publiee', title: 'Publiée' }, icone('publie')) : null);
  ouvrir.addEventListener('click', () => p.naviguer('edition', projet.id));
  return el('li', { class: 'histoire-carte' }, ouvrir,
    el('div', { class: 'histoire-infos' }, code(projet), el('strong', { class: 'histoire-titre', texte: projet.titre }),
      el('small', { class: 'discret', texte: resume(h) })),
    actions(projet));
}

function ligne(projet: Projet<Histoire>): HTMLElement {
  const h = normaliser(projet.contenu);
  const titre = el('button', { type: 'button', class: 'lien histoire-titre', texte: projet.titre });
  titre.addEventListener('click', () => p.naviguer('edition', projet.id));
  return el('tr', {},
    el('td', {}, titre),
    el('td', { texte: resume(h) }),
    el('td', {}, code(projet)),
    el('td', {}, actions(projet)));
}

function afficher(): void {
  const filtres = projets.filter((projet) => {
    if (!recherche) return true;
    const h = normaliser(projet.contenu);
    const c = h.credits;
    return `${projet.titre} ${projet.publication?.code ?? ''} ${[...c.auteurs, ...c.illustrateurs, ...c.voix, c.editeur, c.collection].join(' ')}`
      .toLowerCase().includes(recherche.toLowerCase());
  });
  resultats.replaceChildren(...noeuds(
    message ? el('p', { class: 'information', role: 'status', texte: message }) : null,
    projets.length === 0 ? el('div', { class: 'histoires-vide' }, icone('livre'), el('p', { texte: 'Aucune histoire pour l\'instant. Créez la première !' }))
      : filtres.length === 0 ? el('p', { class: 'discret', texte: 'Aucune histoire ne correspond à la recherche.' })
        : vue === 'cartes' ? el('ul', { class: 'histoires-cartes' }, ...filtres.map(carte))
          : el('table', { class: 'histoires-table' },
            el('thead', {}, el('tr', {}, ...['Histoire', 'Pages et auteurs', 'Code', 'Actions'].map((t) => el('th', { scope: 'col', texte: t })))),
            el('tbody', {}, ...filtres.map(ligne)))));
  compteur.textContent = `Histoires : ${projets.length}`;
  boutonCartes.setAttribute('aria-pressed', String(vue === 'cartes'));
  boutonListe.setAttribute('aria-pressed', String(vue === 'liste'));
}

/* Barre d'actions */

const titreNouveau = el('input', { id: 'titre-nouveau', type: 'text', maxlength: '200', placeholder: 'Ex. : Le loup qui voulait voler' });
const formulaire = el('form', { class: 'creation', hidden: true },
  el('label', { for: 'titre-nouveau', texte: 'Titre de l\'histoire' }),
  el('div', { class: 'actions' }, titreNouveau, el('button', { type: 'submit', class: 'principal', texte: 'Créer' })));
formulaire.addEventListener('submit', async (evenement) => {
  evenement.preventDefault();
  const titre = titreNouveau.value.trim() || 'Nouvelle histoire';
  try {
    const projet = await p.projets.creer({ titre, contenu: nouvelleHistoire(titre) });
    p.naviguer('edition', projet.id);
  } catch (erreur) {
    message = expliquer(erreur);
    afficher();
  }
});

const compteur = el('span', { class: 'compteur' });
const changerVue = (nouvelle: Vue) => {
  vue = nouvelle;
  afficher();
  preferences.ecrire('liste', { vue }).catch(() => null);
};
const boutonCartes = bouton('Vue en cartes', () => changerVue('cartes'), 'vue', undefined, 'grille');
const boutonListe = bouton('Vue liste', () => changerVue('liste'), 'vue', undefined, 'liste');
const champRecherche = el('input', { id: 'recherche', type: 'search', placeholder: 'Rechercher une histoire, un auteur…', 'aria-label': 'Rechercher une histoire' });
champRecherche.addEventListener('input', () => { recherche = champRecherche.value.trim(); afficher(); });

zone.replaceChildren(el('div', { class: 'liste-histoires' },
  el('p', { class: 'surtitre', texte: 'Espace de création' }),
  el('h1', { texte: 'Boîte à histoires' }),
  el('p', { class: 'explication-liste', texte: 'Écrivez une histoire page par page, avec du texte, des images, des sons et des vidéos : une couverture et ses crédits, la narration de chaque page, un son ou un effet entre les pages. Publiée, elle se lit dans le lecteur de Pégase et dans PégaseLab, même sans réseau.' }),
  el('div', { class: 'barre-actions' },
    bouton('Nouvelle histoire', () => { formulaire.hidden = !formulaire.hidden; if (!formulaire.hidden) titreNouveau.focus(); }, 'principal', undefined, 'ajouter'),
    compteur),
  formulaire,
  el('div', { class: 'barre-recherche' },
    el('div', { class: 'recherche' }, icone('chercher'), champRecherche),
    el('div', { class: 'vues', role: 'group', 'aria-label': 'Présentation des histoires' }, boutonListe, boutonCartes)),
  resultats));
await charger();
