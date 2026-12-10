/**
 * Paquets d'un flux Ogg Opus (fichier de référence produit par ffmpeg) : en-tête OpusHead, puis les paquets audio
 * (OpusTags écarté), pour essayer l'assembleur WebM avec de vraies trames Opus.
 */
export function lireOgg(octets) {
  const paquets = [];
  let courant = [];
  for (let p = 0; p + 27 <= octets.length; ) {
    if (String.fromCharCode(...octets.subarray(p, p + 4)) !== 'OggS') throw new Error(`page Ogg attendue à ${p}`);
    const segments = octets[p + 26];
    const table = octets.subarray(p + 27, p + 27 + segments);
    let d = p + 27 + segments;
    for (const t of table) {
      courant.push(octets.subarray(d, d + t));
      d += t;
      if (t < 255) {
        paquets.push(Uint8Array.from(Buffer.concat(courant)));
        courant = [];
      }
    }
    p = d;
  }
  const [config, , ...trames] = paquets;
  if (String.fromCharCode(...config.subarray(0, 8)) !== 'OpusHead') throw new Error('OpusHead attendu');
  return { config, trames };
}
