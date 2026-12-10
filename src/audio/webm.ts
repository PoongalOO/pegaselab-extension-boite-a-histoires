/**
 * Assemblage d'un fichier WebM (Matroska) contenant un flux Opus encodé par WebCodecs (AudioEncoder) : en-tête EBML,
 * segment de taille connue avec Info (durée), Tracks (A_OPUS, OpusHead en CodecPrivate), Cues (une entrée par grappe,
 * pour se déplacer dans le son), puis les grappes (Cluster) de 10 s au plus, faites de SimpleBlock. Module pur, essayé
 * par node --test (fichier lu par ffprobe et décodé par ffmpeg).
 */

/** Durée d'une grappe : les temps des blocs sont relatifs à la grappe, sur 16 bits signés (ms) */
const DUREE_GRAPPE = 10_000;

/** Taille d'élément EBML en entier de longueur variable (vint), sur la longueur minimale ou sur `longueur` octets */
function taille(n: number, longueur?: number): Uint8Array {
  let l = longueur ?? 1;
  while (!longueur && n >= 2 ** (7 * l) - 1) l++;
  const b = new Uint8Array(l);
  let v = n;
  for (let i = l - 1; i >= 0; i--) {
    b[i] = v % 256;
    v = Math.floor(v / 256);
  }
  b[0] |= 0x80 >> (l - 1);
  return b;
}

function identifiant(id: number): Uint8Array {
  const octets: number[] = [];
  for (let v = id; v > 0; v = Math.floor(v / 256)) octets.unshift(v % 256);
  return Uint8Array.from(octets);
}

function concat(parties: Uint8Array[]): Uint8Array {
  const total = parties.reduce((t, p) => t + p.length, 0);
  const r = new Uint8Array(total);
  let d = 0;
  for (const p of parties) {
    r.set(p, d);
    d += p.length;
  }
  return r;
}

function element(id: number, ...contenu: Uint8Array[]): Uint8Array {
  const corps = concat(contenu);
  return concat([identifiant(id), taille(corps.length), corps]);
}

/** Entier non signé, sur la longueur minimale ou sur `longueur` octets */
function entier(id: number, n: number, longueur?: number): Uint8Array {
  let l = longueur ?? 1;
  while (!longueur && n >= 2 ** (8 * l)) l++;
  const b = new Uint8Array(l);
  let v = n;
  for (let i = l - 1; i >= 0; i--) {
    b[i] = v % 256;
    v = Math.floor(v / 256);
  }
  return element(id, b);
}

function flottant(id: number, x: number): Uint8Array {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setFloat64(0, x);
  return element(id, b);
}

const texte = (id: number, t: string) => element(id, new TextEncoder().encode(t));

/** En-tête OpusHead (RFC 7845), quand l'encodeur n'en fournit pas */
export function configOpus(canaux: number, frequence = 48000, preSaut = 312): Uint8Array {
  const b = new Uint8Array(19);
  b.set(new TextEncoder().encode('OpusHead'));
  const v = new DataView(b.buffer);
  v.setUint8(8, 1);
  v.setUint8(9, canaux);
  v.setUint16(10, preSaut, true);
  v.setUint32(12, frequence, true);
  return b;
}

export interface FluxOpus {
  canaux: number;
  /** OpusHead (description du décodeur donnée par l'encodeur) */
  config: Uint8Array;
  /** paquets Opus, dans l'ordre, avec leur durée en microsecondes */
  trames: Array<{ octets: Uint8Array; duree: number }>;
}

export function assemblerWebm({ canaux, config, trames }: FluxOpus): Uint8Array {
  const preSaut = new DataView(config.buffer, config.byteOffset, config.byteLength).getUint16(10, true);
  // temps de chaque trame d'après les durées (les horodatages des encodeurs diffèrent), en millisecondes
  const temps: number[] = [];
  let t = 0;
  for (const tr of trames) {
    temps.push(t / 1000);
    t += tr.duree;
  }
  const dureeMs = Math.max(0, t / 1000 - (preSaut / 48000) * 1000);

  const ebml = element(0x1a45dfa3,
    entier(0x4286, 1), entier(0x42f7, 1), entier(0x42f2, 4), entier(0x42f3, 8),
    texte(0x4282, 'webm'), entier(0x4287, 4), entier(0x4285, 2));
  const info = element(0x1549a966,
    entier(0x2ad7b1, 1_000_000), flottant(0x4489, dureeMs),
    texte(0x4d80, 'Boîte à histoires'), texte(0x5741, 'Boîte à histoires'));
  const pistes = element(0x1654ae6b, element(0xae,
    entier(0xd7, 1), entier(0x73c5, 1), entier(0x9c, 0), texte(0x86, 'A_OPUS'), element(0x63a2, config),
    entier(0x56aa, Math.round((preSaut / 48000) * 1e9)), entier(0x56bb, 80_000_000), entier(0x83, 2),
    element(0xe1, flottant(0xb5, 48000), entier(0x9f, canaux))));

  // grappes de 10 s au plus
  const grappes: Array<{ debut: number; octets: Uint8Array }> = [];
  for (let i = 0; i < trames.length; ) {
    const debut = Math.round(temps[i]);
    const blocs: Uint8Array[] = [entier(0xe7, debut)];
    for (; i < trames.length && temps[i] - debut < DUREE_GRAPPE; i++) {
      const entete = new Uint8Array(4);
      entete[0] = 0x81; // piste 1
      new DataView(entete.buffer).setInt16(1, Math.round(temps[i]) - debut);
      entete[3] = 0x80; // image clé
      blocs.push(element(0xa3, entete, trames[i].octets));
    }
    grappes.push({ debut, octets: element(0x1f43b675, ...blocs) });
  }

  // index (Cues) avant les grappes : positions sur 8 octets, donc taille de l'index connue avant les positions
  const indexAvec = (positions: number[]) => element(0x1c53bb6b, ...grappes.map((g, k) => element(0xbb,
    entier(0xb3, g.debut), element(0xb7, entier(0xf7, 1), entier(0xf1, positions[k], 8)))));
  const tailleIndex = indexAvec(grappes.map(() => 0)).length;
  const positions: number[] = [];
  let position = info.length + pistes.length + tailleIndex;
  for (const g of grappes) {
    positions.push(position);
    position += g.octets.length;
  }
  const corps = concat([info, pistes, indexAvec(positions), ...grappes.map((g) => g.octets)]);
  return concat([ebml, identifiant(0x18538067), taille(corps.length, 8), corps]);
}
