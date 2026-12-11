import { ErreurPegase, pegase, type Contexte } from '@pegase/extension-sdk';
import { el, icone, noeuds } from './dom.js';

export { el, icone, noeuds };

/** Instance du SDK de la page (iframe de l'extension) */
export const p = pegase();

export function bouton(texte: string, action: () => void, classe = '', titre?: string, nomIcone?: string): HTMLButtonElement {
  // titre : nom précis (« Monter la page »), qui contient le texte visible ; aussi en infobulle
  const b = el('button', { type: 'button', class: classe || undefined, title: titre, 'aria-label': titre });
  if (nomIcone) b.append(icone(nomIcone));
  b.append(texte);
  b.addEventListener('click', action);
  return b;
}

/** Bouton d'icône seule, nommé pour les lecteurs d'écran */
export function boutonIcone(nomIcone: string, etiquette: string, action: () => void, classe = ''): HTMLButtonElement {
  const b = el('button', { type: 'button', class: `bouton-icone ${classe}`.trim(), 'aria-label': etiquette, title: etiquette }, icone(nomIcone));
  b.addEventListener('click', action);
  return b;
}

export function principal(): HTMLElement {
  return document.querySelector('main') ?? document.body;
}

let suivant = 0;
export const nouvelId = (prefixe = 'c'): string => prefixe + (++suivant).toString(36);

/** Message d'erreur lisible, selon le code rendu par le Core */
export function expliquer(erreur: unknown): string {
  if (!(erreur instanceof ErreurPegase)) {
    return erreur instanceof Error && erreur.message ? erreur.message : 'Une erreur est survenue.';
  }
  switch (erreur.code) {
    case 'non_connecte': return 'Connectez-vous pour continuer.';
    case 'permission_refusee': return 'Cette fonction n\'est pas autorisée par l\'administrateur de Pégase.';
    case 'extension_inactive': return 'L\'extension a été désactivée.';
    case 'conflit': return 'L\'histoire a été modifiée ailleurs (autre onglet ?) : rechargez la page.';
    case 'annule_par_utilisateur': return 'Action annulée.';
    case 'introuvable': return erreur.message || 'Introuvable.';
    case 'quota_depasse': return 'Votre espace de stockage est plein : supprimez des fichiers ou des histoires.';
    case 'trop_volumineux': return 'Fichier trop volumineux pour Pégase.';
    case 'invalide': return erreur.message || 'Ce fichier n\'est pas accepté par Pégase.';
    default: return erreur.message;
  }
}

/** hauteur : false quand la page règle elle-même la hauteur de son cadre (éditeur en mode écran) */
export async function demarrer(options: { hauteur?: boolean } = {}): Promise<Contexte> {
  const contexte = await p.demarrer();
  if (options.hauteur !== false) {
    p.ajusterHauteur(principal());
  }
  p.surDesactivation(() => {
    principal().replaceChildren(el('p', { class: 'alerte', texte: 'Cette extension vient d\'être désactivée.' }));
  });
  return contexte;
}

/* Champs : lignes « libellé | champ », comme les formulaires du jeu de piste */

export function champTexte(etiquette: string, valeur: string, longueur: number, changer: (v: string) => void, aide?: string, exemple?: string): HTMLElement {
  const id = nouvelId();
  const saisie = el('input', { id, type: 'text', maxlength: String(longueur), placeholder: exemple });
  saisie.value = valeur;
  saisie.addEventListener('input', () => changer(saisie.value));
  return el('div', { class: 'champ' }, el('label', { for: id, texte: etiquette }), saisie, aide ? el('small', { class: 'discret', texte: aide }) : null);
}

/** Zone de texte qui s'agrandit avec son contenu */
export function champZone(etiquette: string, valeur: string, longueur: number, changer: (v: string) => void, aide?: string, lignes = 3, exemple?: string): HTMLElement {
  const id = nouvelId();
  const zone = el('textarea', { id, rows: String(lignes), maxlength: String(longueur), placeholder: exemple });
  zone.value = valeur;
  const ajuster = () => {
    zone.style.height = 'auto';
    zone.style.height = `${Math.min(600, zone.scrollHeight + 2)}px`;
  };
  zone.addEventListener('input', () => {
    changer(zone.value);
    ajuster();
  });
  requestAnimationFrame(ajuster);
  return el('div', { class: 'champ' }, el('label', { for: id, texte: etiquette }), zone, aide ? el('small', { class: 'discret', texte: aide }) : null);
}

export function champNombre(etiquette: string, valeur: number, minimum: number, maximum: number, changer: (v: number) => void, unite?: string, aide?: string): HTMLElement {
  const id = nouvelId();
  const saisie = el('input', { id, type: 'number', min: String(minimum), max: String(maximum), step: '1', inputmode: 'numeric' });
  saisie.value = String(valeur);
  saisie.addEventListener('change', () => {
    const n = Math.round(Number(saisie.value));
    if (saisie.value !== '' && Number.isFinite(n) && n >= minimum && n <= maximum) {
      valeur = n;
      changer(n);
    } else {
      saisie.value = String(valeur);
    }
  });
  return el('div', { class: 'champ champ-court' }, el('label', { for: id, texte: etiquette }),
    el('div', { class: 'avec-unite' }, saisie, unite ? el('span', { class: 'discret', texte: unite }) : null),
    aide ? el('small', { class: 'discret', texte: aide }) : null);
}

export function champListe(etiquette: string, valeur: string, choix: ReadonlyArray<readonly [string, string]>, changer: (v: string) => void): HTMLElement {
  const id = nouvelId();
  const liste = el('select', { id }, ...choix.map(([v, t]) => el('option', { value: v, texte: t, selected: v === valeur })));
  liste.addEventListener('change', () => changer(liste.value));
  return el('div', { class: 'champ champ-court' }, el('label', { for: id, texte: etiquette }), liste);
}

/** Suppression confirmée par un second clic (pas de boîte de dialogue dans l'iframe isolée) ; enIcone : corbeille seule */
export function boutonSupprimer(titre: string, action: () => void, enIcone = false, texte = 'Supprimer'): HTMLButtonElement {
  const b = enIcone ? boutonIcone('supprimer', titre, () => clic(), 'danger') : bouton(texte, () => clic(), 'petit danger', titre, 'supprimer');
  const etiquette = b.getAttribute('aria-label');
  function clic(): void {
    if (b.dataset.confirmer) {
      action();
      return;
    }
    b.dataset.confirmer = '1';
    if (enIcone) {
      b.setAttribute('aria-label', 'Confirmer la suppression');
      b.title = 'Cliquez de nouveau pour confirmer';
      b.classList.add('a-confirmer');
    } else {
      b.replaceChildren(icone('supprimer'), 'Confirmer la suppression');
    }
    setTimeout(() => {
      delete b.dataset.confirmer;
      if (enIcone) {
        b.setAttribute('aria-label', etiquette ?? titre);
        b.title = etiquette ?? titre;
        b.classList.remove('a-confirmer');
      } else {
        b.replaceChildren(icone('supprimer'), texte);
      }
    }, 4000);
  }
  return b;
}
