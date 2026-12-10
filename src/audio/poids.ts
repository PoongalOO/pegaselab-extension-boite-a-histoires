/**
 * Poids des sons : format reconnu d'après le contenu du fichier, poids lisible, poids estimé une fois converti (AAC ou
 * Opus).
 * Module pur, essayé par node --test.
 */

/** Format de conversion : AAC (.m4a), sinon Opus (.webm) si le navigateur ne sait pas encoder en AAC */
export type FormatConversion = 'aac' | 'opus';

/**
 * Réglages de la conversion : voix et musique, pour chaque format. L'Opus garde la même qualité à un débit moindre
 * (32 kb/s suffisent à une voix).
 */
export interface ReglageSon { id: 'voix' | 'musique'; format: FormatConversion; libelle: string; debit: number; canaux: number }
export const REGLAGES: readonly ReglageSon[] = [
  { id: 'voix', format: 'aac', libelle: 'Voix (64 kb/s, mono)', debit: 64000, canaux: 1 },
  { id: 'musique', format: 'aac', libelle: 'Musique (128 kb/s, stéréo)', debit: 128000, canaux: 2 },
  { id: 'voix', format: 'opus', libelle: 'Voix (32 kb/s, mono)', debit: 32000, canaux: 1 },
  { id: 'musique', format: 'opus', libelle: 'Musique (96 kb/s, stéréo)', debit: 96000, canaux: 2 },
];
export const reglages = (format: FormatConversion): ReglageSon[] => REGLAGES.filter((r) => r.format === format);
export const NOM_FORMAT: Record<FormatConversion, string> = { aac: 'AAC (.m4a)', opus: 'Opus (.webm)' };

/** Formats de son, et si Pégase les accepte tels quels (fichiers:medias) */
export interface FormatSon { nom: string; accepte: boolean; aac: boolean }

/** Format d'après les premiers octets du fichier (au moins 12) */
export function formatSon(debut: Uint8Array, nom = ''): FormatSon {
  const ascii = (a: number, b: number) => String.fromCharCode(...debut.subarray(a, b));
  if (ascii(4, 8) === 'ftyp') {
    return { nom: 'M4A (AAC)', accepte: true, aac: true };
  }
  if (ascii(0, 3) === 'ID3' || (debut[0] === 0xff && (debut[1] & 0xe0) === 0xe0 && (debut[1] & 0x06) !== 0)) {
    // en-tête ADTS (AAC brut) : couche 00 ; MP3 : couche non nulle
    return { nom: 'MP3', accepte: true, aac: false };
  }
  if (debut[0] === 0xff && (debut[1] & 0xf6) === 0xf0) return { nom: 'AAC (ADTS)', accepte: false, aac: true };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return { nom: 'WAV', accepte: true, aac: false };
  if (debut[0] === 0x1a && debut[1] === 0x45 && debut[2] === 0xdf && debut[3] === 0xa3) return { nom: 'WebM', accepte: true, aac: false };
  if (ascii(0, 4) === 'OggS') return { nom: 'Ogg', accepte: false, aac: false };
  if (ascii(0, 4) === 'fLaC') return { nom: 'FLAC', accepte: false, aac: false };
  if (ascii(0, 4) === 'FORM' && /AIF[FC]/.test(ascii(8, 12))) return { nom: 'AIFF', accepte: false, aac: false };
  const extension = /\.([a-z0-9]{2,4})$/i.exec(nom)?.[1]?.toUpperCase();
  return { nom: extension ?? 'inconnu', accepte: false, aac: false };
}

/** Poids lisible : « 850 Ko », « 4,2 Mo » */
export function poidsLisible(octets: number): string {
  if (octets < 1000) return `${octets} o`;
  if (octets < 1_000_000) return `${Math.round(octets / 1000)} Ko`;
  const mo = octets / 1_000_000;
  return `${mo.toLocaleString('fr-FR', { maximumFractionDigits: mo < 10 ? 1 : 0 })} Mo`;
}

/** Durée lisible : « 45 s », « 3 min 12 s » */
export function dureeLisible(secondes: number): string {
  const s = Math.round(secondes);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
}

/**
 * Poids estimé une fois converti : débit × durée, plus l'enveloppe du fichier. M4A : table des tailles (4 octets par
 * trame AAC de 1024 échantillons à 48 kHz) et en-tête ; WebM : en-tête de bloc (7 octets par trame Opus de 20 ms),
 * grappes et en-tête.
 */
export function poidsEstime(duree: number, reglage: ReglageSon, frequence = 48000): number {
  if (reglage.format === 'opus') return Math.round((reglage.debit / 8) * duree + Math.ceil(duree * 50) * 7 + Math.ceil(duree / 10) * 20 + 600);
  const trames = Math.ceil((duree * frequence) / 1024);
  return Math.round((reglage.debit / 8) * duree + trames * 4 + 1200);
}

/** Écart en pourcentage, arrondi : « −67 % », « +5 % » */
export function ecart(avant: number, apres: number): string {
  const e = Math.round(((apres - avant) / avant) * 100);
  return `${e <= 0 ? '−' : '+'}${Math.abs(e)} %`;
}

/** Limite de Pégase pour un son ou une vidéo déposé (fichiers:medias) */
export const MEDIA_MAXIMUM = 15 * 1024 * 1024;
