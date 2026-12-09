import type { SonTransition, Transition, VisuelTransition } from './modele.js';

/**
 * Transitions entre les pages : son joué avant la page (page qui tourne, carillon, clochette synthétisés par Web
 * Audio : aucun fichier à télécharger ni droit à céder ; ou son déposé par l'auteur), puis effet visuel à l'entrée de
 * la page (CSS). L'effet visuel est retiré quand l'appareil demande moins d'animations.
 */

type ContexteAudio = AudioContext;
let contexte: ContexteAudio | null = null;

/** Contexte Web Audio, créé au premier geste de la personne (règle de lecture automatique des navigateurs) */
function audio(): ContexteAudio | null {
  if (contexte) return contexte;
  const Classe = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
  if (!Classe) return null;
  try {
    contexte = new Classe();
  } catch {
    contexte = null;
  }
  return contexte;
}

/** À appeler pendant un geste (clic, touche) : le contexte audio peut alors démarrer */
export function deverrouillerAudio(): void {
  const c = audio();
  if (c?.state === 'suspended') c.resume().catch(() => undefined);
}

const attendre = (ms: number) => new Promise<void>((fin) => setTimeout(fin, ms));

/** Bruit filtré qui balaie les aigus : une page qui tourne (0,45 s) */
function pageQuiTourne(c: ContexteAudio, debut: number): number {
  const duree = 0.45;
  const tampon = c.createBuffer(1, Math.ceil(c.sampleRate * duree), c.sampleRate);
  const donnees = tampon.getChannelData(0);
  for (let i = 0; i < donnees.length; i++) donnees[i] = Math.random() * 2 - 1;
  const source = c.createBufferSource();
  source.buffer = tampon;
  const filtre = c.createBiquadFilter();
  filtre.type = 'bandpass';
  filtre.Q.value = 0.9;
  filtre.frequency.setValueAtTime(700, debut);
  filtre.frequency.exponentialRampToValueAtTime(3800, debut + duree * 0.7);
  const volume = c.createGain();
  volume.gain.setValueAtTime(0.0001, debut);
  volume.gain.exponentialRampToValueAtTime(0.35, debut + 0.06);
  volume.gain.exponentialRampToValueAtTime(0.12, debut + 0.25);
  volume.gain.exponentialRampToValueAtTime(0.0001, debut + duree);
  source.connect(filtre).connect(volume).connect(c.destination);
  source.start(debut);
  source.stop(debut + duree);
  return duree;
}

/** Note tenue qui s'éteint : fondamentale et partiels (cloche) */
function note(c: ContexteAudio, debut: number, frequence: number, duree: number, partiels: Array<[number, number]>, force = 0.22): void {
  for (const [rapport, niveau] of [[1, 1] as [number, number], ...partiels]) {
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = frequence * rapport;
    const volume = c.createGain();
    volume.gain.setValueAtTime(0.0001, debut);
    volume.gain.exponentialRampToValueAtTime(force * niveau, debut + 0.01);
    volume.gain.exponentialRampToValueAtTime(0.0001, debut + duree / rapport ** 0.3);
    osc.connect(volume).connect(c.destination);
    osc.start(debut);
    osc.stop(debut + duree);
  }
}

/** Trois notes descendantes (mi, do, sol) : 1,1 s */
function carillon(c: ContexteAudio, debut: number): number {
  [1318.5, 1046.5, 784].forEach((f, i) => note(c, debut + i * 0.17, f, 0.75, [[2, 0.3], [3, 0.1]], 0.18));
  return 1.1;
}

/** Une clochette claire : partiels inharmoniques, 0,9 s */
function clochette(c: ContexteAudio, debut: number): number {
  note(c, debut, 1975.5, 0.9, [[2.76, 0.35], [5.4, 0.15]], 0.16);
  return 0.9;
}

/**
 * Son d'une transition ; rend quand il est fini (au plus 6 s). adresse : celle du son déposé par l'auteur (« perso »).
 * Aucun son si le navigateur refuse de jouer (lecture automatique bloquée) : la page s'ouvre quand même.
 */
export async function jouerSon(son: SonTransition, adresse?: string | null): Promise<void> {
  if (son === 'aucun') return;
  if (son === 'perso') {
    if (!adresse) return;
    const lecteur = new Audio(adresse);
    await Promise.race([
      new Promise<void>((fin) => {
        lecteur.addEventListener('ended', () => fin(), { once: true });
        lecteur.addEventListener('error', () => fin(), { once: true });
        lecteur.play().catch(() => fin());
      }),
      attendre(6000),
    ]);
    lecteur.pause();
    return;
  }
  const c = audio();
  if (!c) return;
  if (c.state === 'suspended') await c.resume().catch(() => undefined);
  if (c.state !== 'running') return;
  const debut = c.currentTime + 0.02;
  const duree = son === 'page' ? pageQuiTourne(c, debut) : son === 'carillon' ? carillon(c, debut) : clochette(c, debut);
  await attendre(Math.min(6000, duree * 1000));
}

/** L'appareil demande moins d'animations */
export function moinsDAnimations(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Classe CSS de l'effet d'entrée d'une page (livre.css), selon le sens de lecture */
export function classeEffet(visuel: VisuelTransition, arriere: boolean): string | null {
  if (visuel === 'aucun' || moinsDAnimations()) return null;
  return `effet-${visuel}${arriere ? ' effet-arriere' : ''}`;
}

/** Durée de l'effet visuel (livre.css), pour attendre sa fin avant de retirer la classe */
export const DUREE_EFFET = 550;

export type { Transition };
