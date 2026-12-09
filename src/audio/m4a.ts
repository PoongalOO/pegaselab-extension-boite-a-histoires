/**
 * Assemblage d'un fichier M4A (conteneur MP4, une piste audio AAC) à partir des trames rendues par l'encodeur AAC du
 * navigateur (WebCodecs). Boîte moov avant mdat : lecture possible avant la fin du téléchargement, et fichier reconnu
 * par Pégase comme « audio/mp4 » progressif. Module pur, sans DOM : essayé par node --test.
 */

export interface PisteAac {
  /** fréquence d'échantillonnage (Hz) */
  frequence: number;
  canaux: number;
  /** AudioSpecificConfig (2 octets ou plus), rendue par l'encodeur ou construite par configAac */
  config: Uint8Array;
  /** trames AAC brutes, 1024 échantillons chacune */
  trames: Uint8Array[];
  /** débit moyen (bit/s), indiqué dans le fichier */
  debit?: number;
}

const FREQUENCES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

/** AudioSpecificConfig AAC-LC (type d'objet 2) */
export function configAac(frequence: number, canaux: number): Uint8Array {
  const indice = FREQUENCES.indexOf(frequence);
  if (indice < 0) throw new Error(`Fréquence non prise en charge par AAC : ${frequence} Hz`);
  const valeur = (2 << 11) | (indice << 7) | (canaux << 3);
  return new Uint8Array([valeur >> 8, valeur & 0xff]);
}

/** Écriture d'octets en gros-boutiste */
class Tampon {
  private parties: Uint8Array[] = [];
  longueur = 0;
  octets(o: Uint8Array | number[]): this {
    const u = o instanceof Uint8Array ? o : new Uint8Array(o);
    this.parties.push(u);
    this.longueur += u.length;
    return this;
  }
  u8(n: number): this { return this.octets([n & 0xff]); }
  u16(n: number): this { return this.octets([(n >> 8) & 0xff, n & 0xff]); }
  u24(n: number): this { return this.octets([(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]); }
  u32(n: number): this { return this.octets([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]); }
  ascii(t: string): this { return this.octets([...t].map((c) => c.charCodeAt(0))); }
  zeros(n: number): this { return this.octets(new Uint8Array(n)); }
  fin(): Uint8Array {
    const r = new Uint8Array(this.longueur);
    let p = 0;
    for (const x of this.parties) { r.set(x, p); p += x.length; }
    return r;
  }
}

function boite(type: string, ...contenu: Uint8Array[]): Uint8Array {
  const corps = new Tampon();
  for (const c of contenu) corps.octets(c);
  const c = corps.fin();
  return new Tampon().u32(8 + c.length).ascii(type).octets(c).fin();
}
/** Boîte complète : version et drapeaux */
function boitePleine(type: string, version: number, drapeaux: number, contenu: Uint8Array): Uint8Array {
  return boite(type, new Tampon().u8(version).u24(drapeaux).octets(contenu).fin());
}
const MATRICE = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000];

/** Descripteur MPEG-4 (balise, longueur sur un octet ou plus) */
function descripteur(balise: number, contenu: Uint8Array): Uint8Array {
  const longueur: number[] = [];
  let n = contenu.length;
  do { longueur.unshift(n & 0x7f); n >>= 7; } while (n > 0);
  for (let i = 0; i < longueur.length - 1; i++) longueur[i] |= 0x80;
  return new Tampon().u8(balise).octets(longueur).octets(contenu).fin();
}

function esds(piste: PisteAac, tailleMax: number): Uint8Array {
  const debit = Math.round(piste.debit ?? 0);
  const decodeur = descripteur(4, new Tampon()
    .u8(0x40) // MPEG-4 audio
    .u8((0x05 << 2) | 1) // flux audio
    .u24(tailleMax).u32(debit).u32(debit)
    .octets(descripteur(5, piste.config)).fin());
  const es = descripteur(3, new Tampon().u16(1).u8(0).octets(decodeur).octets(descripteur(6, new Uint8Array([2]))).fin());
  return boitePleine('esds', 0, 0, es);
}

function moov(piste: PisteAac, decalage: number): Uint8Array {
  const n = piste.trames.length;
  const duree = n * 1024;
  const tailleMax = piste.trames.reduce((m, t) => Math.max(m, t.length), 0);
  const mvhd = boitePleine('mvhd', 0, 0, new Tampon()
    .u32(0).u32(0).u32(piste.frequence).u32(duree)
    .u32(0x00010000).u16(0x0100).zeros(10)
    .octets(MATRICE.flatMap((v) => [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff]))
    .zeros(24).u32(2).fin());
  const tkhd = boitePleine('tkhd', 0, 3, new Tampon()
    .u32(0).u32(0).u32(1).u32(0).u32(duree).zeros(8)
    .u16(0).u16(0).u16(0x0100).u16(0)
    .octets(MATRICE.flatMap((v) => [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff]))
    .u32(0).u32(0).fin());
  const mdhd = boitePleine('mdhd', 0, 0, new Tampon().u32(0).u32(0).u32(piste.frequence).u32(duree).u16(0x55c4).u16(0).fin());
  const hdlr = boitePleine('hdlr', 0, 0, new Tampon().u32(0).ascii('soun').zeros(12).ascii('SoundHandler').u8(0).fin());
  const smhd = boitePleine('smhd', 0, 0, new Tampon().u16(0).u16(0).fin());
  const dinf = boite('dinf', boitePleine('dref', 0, 0, new Tampon().u32(1).octets(boitePleine('url ', 0, 1, new Uint8Array(0))).fin()));
  const mp4a = boite('mp4a', new Tampon()
    .zeros(6).u16(1) // référence de données
    .zeros(8).u16(piste.canaux).u16(16).u16(0).u16(0)
    .u32((piste.frequence & 0xffff) << 16)
    .octets(esds(piste, tailleMax)).fin());
  const stsd = boitePleine('stsd', 0, 0, new Tampon().u32(1).octets(mp4a).fin());
  const stts = boitePleine('stts', 0, 0, new Tampon().u32(1).u32(n).u32(1024).fin());
  const stsc = boitePleine('stsc', 0, 0, new Tampon().u32(1).u32(1).u32(n).u32(1).fin());
  const tailles = new Tampon().u32(0).u32(n);
  for (const t of piste.trames) tailles.u32(t.length);
  const stsz = boitePleine('stsz', 0, 0, tailles.fin());
  const stco = boitePleine('stco', 0, 0, new Tampon().u32(1).u32(decalage).fin());
  const stbl = boite('stbl', stsd, stts, stsc, stsz, stco);
  const trak = boite('trak', tkhd, boite('mdia', mdhd, hdlr, boite('minf', smhd, dinf, stbl)));
  return boite('moov', mvhd, trak);
}

/** Fichier M4A complet : ftyp, moov, mdat */
export function assemblerM4a(piste: PisteAac): Uint8Array {
  if (!piste.trames.length) throw new Error('Aucune trame audio à assembler.');
  const ftyp = boite('ftyp', new Tampon().ascii('M4A ').u32(0).ascii('M4A ').ascii('isom').ascii('mp42').fin());
  const donnees = piste.trames.reduce((s, t) => s + t.length, 0);
  // taille de moov indépendante du décalage (stco sur 32 bits) : calculée une fois avec un décalage provisoire
  const taille = moov(piste, 0).length;
  const decalage = ftyp.length + taille + 8;
  const resultat = new Tampon().octets(ftyp).octets(moov(piste, decalage)).u32(8 + donnees).ascii('mdat');
  for (const t of piste.trames) resultat.octets(t);
  return resultat.fin();
}
