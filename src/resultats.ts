/**
 * Résultats anonymes des lectures : un résultat par lecture (session du joueur), sans pseudo. Le joueur envoie le
 * rang de la page ouverte en dernier, le nombre de pages vues et si la fin a été atteinte ; l'auteur voit des
 * compteurs : lectures commencées, lues jusqu'au bout, page où les lecteurs s'arrêtent le plus. Module pur.
 */

/** Résultat envoyé par le joueur (resultats.enregistrer) */
export interface Lecture {
  score: number;
  termine: boolean;
  details: { page: number; total: number; vues: number };
}

/** page : 0 pour la couverture, 1 à total pour les pages, total + 1 pour la fin */
export function lecture(page: number, total: number, vues: Set<number>): Lecture {
  const fin = page > total;
  return { score: vues.size, termine: fin, details: { page: Math.min(page, total + 1), total, vues: vues.size } };
}

export interface Compteurs {
  commencees: number;
  terminees: number;
  /** arrêts par page (lectures non terminées), du rang 1 au total ; la couverture au rang 0 */
  arrets: number[];
  /** page où les lecteurs s'arrêtent le plus (rang), null si aucune */
  arretPrincipal: { page: number; lectures: number } | null;
}

/** Compteurs d'après les résultats reçus par l'auteur (resultats.lister) */
export function compter(resultats: ReadonlyArray<{ termine?: boolean; details?: Record<string, unknown> }>, total: number): Compteurs {
  const arrets = new Array<number>(total + 1).fill(0);
  let terminees = 0;
  for (const r of resultats) {
    if (r.termine) {
      terminees++;
      continue;
    }
    const page = Number(r.details?.page);
    if (Number.isInteger(page) && page >= 0 && page <= total) arrets[page]++;
  }
  let arretPrincipal: Compteurs['arretPrincipal'] = null;
  arrets.forEach((n, page) => {
    if (n > 0 && (!arretPrincipal || n > arretPrincipal.lectures)) arretPrincipal = { page, lectures: n };
  });
  return { commencees: resultats.length, terminees, arrets, arretPrincipal };
}
