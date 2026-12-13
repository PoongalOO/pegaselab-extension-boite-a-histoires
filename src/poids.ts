/**
 * Poids des fichiers : poids lisible et limite de Pégase. La conversion des sons et des vidéos est faite par Pégase
 * (fenêtres de conversion communes, option alleger de fichiers.deposer : sons, Pégase 1.64.0 ; vidéos, 1.67.0).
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
