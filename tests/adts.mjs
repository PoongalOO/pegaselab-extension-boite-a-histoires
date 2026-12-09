// Lecture d'un flux AAC ADTS (fichier de référence fabriqué par ffmpeg) : trames brutes et AudioSpecificConfig, comme
// les rend l'encodeur AAC du navigateur
const FREQUENCES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

export function lireAdts(octets) {
  const trames = [];
  let frequence = 0;
  let canaux = 0;
  let config = null;
  for (let p = 0; p + 7 <= octets.length; ) {
    if (octets[p] !== 0xff || (octets[p + 1] & 0xf6) !== 0xf0) throw new Error(`ADTS : synchronisation perdue à ${p}`);
    const protection = (octets[p + 1] & 1) === 0;
    const profil = (octets[p + 2] >> 6) + 1;
    const indice = (octets[p + 2] >> 2) & 0x0f;
    canaux = ((octets[p + 2] & 1) << 2) | (octets[p + 3] >> 6);
    const longueur = ((octets[p + 3] & 3) << 11) | (octets[p + 4] << 3) | (octets[p + 5] >> 5);
    const entete = protection ? 9 : 7;
    frequence = FREQUENCES[indice];
    const valeur = (profil << 11) | (indice << 7) | (canaux << 3);
    config ??= new Uint8Array([valeur >> 8, valeur & 0xff]);
    trames.push(octets.slice(p + entete, p + longueur));
    p += longueur;
  }
  return { frequence, canaux, config, trames };
}
