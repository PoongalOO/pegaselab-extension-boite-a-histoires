/** Construction du DOM sans innerHTML (éditeur, livre) */

/** Élément HTML construit sans innerHTML : les textes passent par textContent */
export function el<K extends keyof HTMLElementTagNameMap>(
  balise: K,
  attributs: Record<string, string | boolean | undefined> = {},
  ...enfants: Array<Node | string | null | undefined | false>
): HTMLElementTagNameMap[K] {
  const element = document.createElement(balise);
  for (const [nom, valeur] of Object.entries(attributs)) {
    if (valeur === undefined || valeur === false) continue;
    if (nom === 'texte') {
      element.textContent = String(valeur);
    } else {
      element.setAttribute(nom, valeur === true ? '' : valeur);
    }
  }
  for (const enfant of enfants) {
    if (enfant !== null && enfant !== undefined && enfant !== false) {
      element.append(enfant);
    }
  }
  return element;
}

/** Nœuds présents seulement (pour replaceChildren) */
export function noeuds(...elements: Array<Node | null | undefined | false>): Node[] {
  return elements.filter((n): n is Node => n !== null && n !== undefined && n !== false);
}


const SVG = 'http://www.w3.org/2000/svg';
/** tracés des icônes (24 × 24, trait) : dessinés pour l'extension, sans police ni fichier externe */
const ICONES: Record<string, string[]> = {
  modifier: ['M4 20h4L19 9l-4-4L4 16v4z', 'M14 6l4 4'],
  statistiques: ['M4 20V10', 'M10 20V4', 'M16 20v-7', 'M22 20H2'],
  copier: ['M8 8h12v12H8z', 'M4 16V4h12'],
  supprimer: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v6', 'M14 11v6'],
  ajouter: ['M12 5v14', 'M5 12h14'],
  retour: ['M15 5l-7 7 7 7'],
  aide: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.8.4-1 1-1 1.7', 'M12 17h.01'],
  publier: ['M12 16V4', 'M7 9l5-5 5 5', 'M5 20h14'],
  imprimer: ['M6 9V3h12v6', 'M6 18H4v-7h16v7h-2', 'M6 14h12v7H6z'],
  nfc: ['M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M9 9a4 4 0 0 1 0 6', 'M12 7a7 7 0 0 1 0 10', 'M15 5a10 10 0 0 1 0 14'],
  enregistrer: ['M5 4h11l3 3v13H5z', 'M8 4v5h7V4', 'M8 20v-6h8v6'],
  liste: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4 6h.01', 'M4 12h.01', 'M4 18h.01'],
  grille: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
  chercher: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-4-4'],
  livre: ['M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z', 'M4 19V5', 'M8 7h7'],
  couverture: ['M5 3h14v18H5z', 'M8 7h8', 'M8 11h5', 'M9 15l2 2 4-4'],
  personnes: ['M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1', 'M16 3.5a4 4 0 0 1 0 7', 'M19 14a6 6 0 0 1 3 5.2V21'],
  palette: ['M12 22a10 10 0 1 1 10-10c0 2-1.5 3-3 3h-2a2 2 0 0 0-1 3.7c.5.4.6 1.3 0 2-.8.9-2.3 1.3-4 1.3z', 'M7.5 11.5h.01', 'M10.5 7.5h.01', 'M15.5 8.5h.01'],
  lecture: ['M7 4l13 8-13 8z'],
  pause: ['M7 4h4v16H7z', 'M13 4h4v16h-4z'],
  suivant: ['M9 5l7 7-7 7'],
  precedent: ['M15 5l-7 7 7 7'],
  oeil: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  page: ['M6 3h9l4 4v14H6z', 'M14 3v5h5', 'M9 13h7', 'M9 17h5'],
  texte: ['M5 6h14', 'M12 6v13', 'M9 19h6'],
  image: ['M3 5h18v14H3z', 'M8 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z', 'M21 16l-5-5-9 8'],
  son: ['M4 9h4l5-4v14l-5-4H4z', 'M16 9a4 4 0 0 1 0 6', 'M19 6a8 8 0 0 1 0 12'],
  video: ['M3 6h13v12H3z', 'M16 10l5-3v10l-5-3z'],
  monter: ['M12 19V5', 'M6 11l6-6 6 6'],
  descendre: ['M12 5v14', 'M6 13l6 6 6-6'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  publie: ['M5 12l4 4 10-10'],
  depublier: ['M12 4v12', 'M7 11l5 5 5-5', 'M4 4l16 16'],
  desinstaller: ['M7 3h10v18H7z', 'M11 18h2', 'M10 9l4 4', 'M14 9l-4 4'],
  sommaire: ['M8 6h12', 'M8 12h12', 'M8 18h12', 'M4 6h.01', 'M4 12h.01', 'M4 18h.01'],
  convertir: ['M4 7h13', 'M14 4l3 3-3 3', 'M20 17H7', 'M10 14l-3 3 3 3'],
  verifier: ['M9 12l2 2 4-4', 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z'],
  poignee: ['M9 5h.01', 'M15 5h.01', 'M9 12h.01', 'M15 12h.01', 'M9 19h.01', 'M15 19h.01'],
  fermer: ['M6 6l12 12', 'M18 6L6 18'],
};

/** Icône SVG décorative (aria-hidden) */
export function icone(nom: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('icone');
  for (const d of ICONES[nom] ?? []) {
    const trace = document.createElementNS(SVG, 'path');
    trace.setAttribute('d', d);
    svg.append(trace);
  }
  return svg;
}
