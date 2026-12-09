import { assemblerM4a, configAac } from './m4a.js';
import type { ReglageAac } from './poids.js';

/**
 * Conversion d'un son en AAC (.m4a) dans le navigateur de l'auteur : décodage (Web Audio), encodage AAC (WebCodecs
 * AudioEncoder, encodeur du système), assemblage M4A (m4a.ts). Aucun envoi à un service : le fichier converti est
 * ensuite déposé dans Pégase comme un autre. Encodeur AAC présent dans Chrome et Edge sous Windows et macOS, et dans
 * Safari récent ; absent de Firefox et de Chrome sous Linux : l'éditeur le dit et garde le fichier d'origine.
 */

const FREQUENCES = [48000, 44100];

type ConfigEncodeur = AudioEncoderConfig & { aac?: { format: 'aac' | 'adts' } };

function configuration(reglage: ReglageAac, frequence: number, canaux: number): ConfigEncodeur {
  return { codec: 'mp4a.40.2', sampleRate: frequence, numberOfChannels: canaux, bitrate: reglage.debit, aac: { format: 'aac' } };
}

/** Fréquence à laquelle le navigateur sait encoder en AAC pour ce réglage, ou null s'il ne le sait pas */
export async function aacPossible(reglage: ReglageAac, canaux = reglage.canaux): Promise<number | null> {
  const Encodeur = (globalThis as { AudioEncoder?: typeof AudioEncoder }).AudioEncoder;
  if (!Encodeur) return null;
  for (const frequence of FREQUENCES) {
    try {
      const r = await Encodeur.isConfigSupported(configuration(reglage, frequence, canaux));
      if (r.supported) return frequence;
    } catch {
      // configuration refusée : fréquence suivante
    }
  }
  return null;
}

/** Son décodé (Web Audio), rééchantillonné à la fréquence demandée */
async function decoder(fichier: Blob, frequence: number): Promise<AudioBuffer> {
  const Contexte = (globalThis as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext;
  if (!Contexte) throw new Error('Ce navigateur ne sait pas lire ce son.');
  const contexte = new Contexte(1, 1, frequence);
  return contexte.decodeAudioData(await fichier.arrayBuffer());
}

/** Durée d'un son en secondes, ou null si le navigateur ne sait pas le lire */
export async function dureeSon(fichier: Blob): Promise<number | null> {
  try {
    return (await decoder(fichier, 44100)).duration;
  } catch {
    return null;
  }
}

/** Canaux du son, mêlés en mono si le réglage le demande */
function canauxPlanaires(son: AudioBuffer, canaux: number): Float32Array[] {
  if (canaux === son.numberOfChannels) return Array.from({ length: canaux }, (_, i) => son.getChannelData(i));
  if (canaux === 1) {
    const mono = new Float32Array(son.length);
    for (let c = 0; c < son.numberOfChannels; c++) {
      const d = son.getChannelData(c);
      for (let i = 0; i < d.length; i++) mono[i] += d[i] / son.numberOfChannels;
    }
    return [mono];
  }
  // stéréo demandée, son mono : même canal à gauche et à droite
  const d = son.getChannelData(0);
  return [d, d];
}

/**
 * Son converti en AAC (.m4a, type audio/mp4) ; progression de 0 à 1. Erreur si le navigateur ne sait pas encoder en
 * AAC ou ne sait pas lire le son d'origine.
 */
export async function convertirEnAac(fichier: Blob, reglage: ReglageAac, progression?: (avance: number) => void): Promise<Blob> {
  const frequenceTest = await aacPossible(reglage, 1);
  if (!frequenceTest) throw new Error('Ce navigateur ne sait pas encoder en AAC.');
  const son = await decoder(fichier, frequenceTest);
  const canaux = Math.min(reglage.canaux, Math.max(1, son.numberOfChannels));
  const frequence = (await aacPossible(reglage, canaux)) ?? frequenceTest;
  const plans = canauxPlanaires(son.sampleRate === frequence ? son : await decoder(fichier, frequence), canaux);
  const longueur = plans[0].length;

  const trames: Uint8Array[] = [];
  let config: Uint8Array | null = null;
  let erreur: unknown = null;
  const encodeur = new AudioEncoder({
    output: (morceau, meta) => {
      const octets = new Uint8Array(morceau.byteLength);
      morceau.copyTo(octets);
      trames.push(octets);
      const description = meta?.decoderConfig?.description;
      if (description && !config) {
        config = ArrayBuffer.isView(description)
          ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength).slice()
          : new Uint8Array(description as ArrayBuffer).slice();
      }
    },
    error: (e) => { erreur = e; },
  });
  encodeur.configure(configuration(reglage, frequence, canaux));
  const BLOC = 4096;
  for (let debut = 0; debut < longueur && !erreur; debut += BLOC) {
    const n = Math.min(BLOC, longueur - debut);
    const donnees = new Float32Array(n * canaux);
    for (let c = 0; c < canaux; c++) donnees.set(plans[c].subarray(debut, debut + n), c * n);
    const morceau = new AudioData({ format: 'f32-planar', sampleRate: frequence, numberOfFrames: n, numberOfChannels: canaux, timestamp: Math.round((debut / frequence) * 1e6), data: donnees });
    encodeur.encode(morceau);
    morceau.close();
    // file d'attente de l'encodeur bornée : la page reste réactive
    while (encodeur.encodeQueueSize > 16 && !erreur) await new Promise((fin) => setTimeout(fin, 5));
    progression?.(Math.min(0.99, (debut + n) / longueur));
  }
  if (!erreur) await encodeur.flush().catch((e) => { erreur = e; });
  if (encodeur.state !== 'closed') encodeur.close();
  if (erreur) throw erreur instanceof Error ? erreur : new Error('La conversion en AAC a échoué.');
  progression?.(1);
  const m4a = assemblerM4a({ frequence, canaux, config: config ?? configAac(frequence, canaux), trames, debit: reglage.debit });
  return new Blob([m4a.buffer as ArrayBuffer], { type: 'audio/mp4' });
}
