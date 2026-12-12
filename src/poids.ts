/**
 * Poids des fichiers : poids lisible et limite de Pégase. La conversion des sons est faite par Pégase (fenêtre de
 * conversion commune, option alleger de fichiers.deposer, Pégase 1.64.0).
 */

/** Poids lisible : « 850 Ko », « 4,2 Mo » */
export function poidsLisible(octets: number): string {
  if (octets < 1000) return `${octets} o`;
  if (octets < 1_000_000) return `${Math.round(octets / 1000)} Ko`;
  const mo = octets / 1_000_000;
  return `${mo.toLocaleString('fr-FR', { maximumFractionDigits: mo < 10 ? 1 : 0 })} Mo`;
}

/** Limite de Pégase pour un son ou une vidéo déposé (fichiers:medias) */
export const MEDIA_MAXIMUM = 15 * 1024 * 1024;
