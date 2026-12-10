import { assemblerM4a, configAac } from './m4a.js';
import type { FormatConversion, ReglageSon } from './poids.js';
import { assemblerWebm, configOpus } from './webm.js';

/**
 * Conversion d'un son dans le navigateur de l'auteur : décodage (Web Audio), encodage (WebCodecs AudioEncoder,
 * encodeur du navigateur ou du système), assemblage du fichier (m4a.ts ou webm.ts). Aucun envoi à un service : le
 * fichier converti est ensuite déposé dans Pégase comme un autre.
 *
 * AAC (.m4a) : Chrome et Edge sous Windows et macOS, Safari 26 ; lu partout. Opus (.webm) : Chrome, Edge et Firefox
 * sur tous les systèmes, Chrome sous Linux compris ; lu partout sauf sur les iPhone et iPad antérieurs à iOS 17.4.
 * L'éditeur propose l'AAC quand le navigateur sait l'encoder, l'Opus sinon.
 */

const FREQUENCES: Record<FormatConversion, number[]> = { aac: [48000, 44100], opus: [48000] };

type ConfigEncodeur = AudioEncoderConfig & { aac?: { format: 'aac' | 'adts' }; opus?: { format: 'opus' } };

function configuration(reglage: ReglageSon, frequence: number, canaux: number): ConfigEncodeur {
  return reglage.format === 'aac'
    ? { codec: 'mp4a.40.2', sampleRate: frequence, numberOfChannels: canaux, bitrate: reglage.debit, aac: { format: 'aac' } }
    : { codec: 'opus', sampleRate: frequence, numberOfChannels: canaux, bitrate: reglage.debit };
}

/** Fréquence à laquelle le navigateur sait encoder ce réglage, ou null s'il ne le sait pas */
export async function encodagePossible(reglage: ReglageSon, canaux = reglage.canaux): Promise<number | null> {
  const Encodeur = (globalThis as { AudioEncoder?: typeof AudioEncoder }).AudioEncoder;
  if (!Encodeur) return null;
  for (const frequence of FREQUENCES[reglage.format]) {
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

function copie(donnees: AllowSharedBufferSource): Uint8Array {
  return ArrayBuffer.isView(donnees)
    ? new Uint8Array(donnees.buffer, donnees.byteOffset, donnees.byteLength).slice()
    : new Uint8Array(donnees as ArrayBuffer).slice();
}

/**
 * Son converti (AAC : .m4a, audio/mp4 ; Opus : .webm, audio/webm) ; progression de 0 à 1. Erreur si le navigateur ne
 * sait pas encoder ce format ou ne sait pas lire le son d'origine.
 */
export async function convertir(fichier: Blob, reglage: ReglageSon, progression?: (avance: number) => void): Promise<Blob> {
  const frequenceTest = await encodagePossible(reglage, 1);
  if (!frequenceTest) throw new Error(`Ce navigateur ne sait pas encoder en ${reglage.format === 'aac' ? 'AAC' : 'Opus'}.`);
  const son = await decoder(fichier, frequenceTest);
  const canaux = Math.min(reglage.canaux, Math.max(1, son.numberOfChannels));
  const frequence = (await encodagePossible(reglage, canaux)) ?? frequenceTest;
  const plans = canauxPlanaires(son.sampleRate === frequence ? son : await decoder(fichier, frequence), canaux);
  const longueur = plans[0].length;

  const trames: Array<{ octets: Uint8Array; duree: number }> = [];
  let config: Uint8Array | null = null;
  let erreur: unknown = null;
  const encodeur = new AudioEncoder({
    output: (morceau, meta) => {
      const octets = new Uint8Array(morceau.byteLength);
      morceau.copyTo(octets);
      // durée de la trame : 1024 échantillons en AAC, 20 ms en Opus par défaut
      trames.push({ octets, duree: morceau.duration ?? (reglage.format === 'aac' ? (1024 / frequence) * 1e6 : 20000) });
      const description = meta?.decoderConfig?.description;
      if (description && !config) config = copie(description);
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
  if (erreur) throw erreur instanceof Error ? erreur : new Error('La conversion a échoué.');
  progression?.(1);
  const fichierConverti = reglage.format === 'aac'
    ? assemblerM4a({ frequence, canaux, config: config ?? configAac(frequence, canaux), trames: trames.map((t) => t.octets), debit: reglage.debit })
    : assemblerWebm({ canaux, config: config ?? configOpus(canaux), trames });
  return new Blob([fichierConverti.buffer as ArrayBuffer], { type: reglage.format === 'aac' ? 'audio/mp4' : 'audio/webm' });
}
