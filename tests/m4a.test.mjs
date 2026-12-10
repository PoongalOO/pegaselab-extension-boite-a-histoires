import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compiler } from './compiler.mjs';
import { lireAdts } from './adts.mjs';

const { m4a, poids } = await compiler('src/audio/m4a.ts', 'src/audio/poids.ts');
const adts = lireAdts(new Uint8Array(readFileSync('tests/donnees/la-440.aac')));

/** Boîtes de premier niveau, parcourues comme Pégase (TypesMedias::mp4) */
function boites(o) {
  const vue = new DataView(o.buffer, o.byteOffset, o.byteLength);
  const liste = [];
  for (let p = 0; p < o.length; ) {
    const longueur = vue.getUint32(p);
    const nom = String.fromCharCode(...o.subarray(p + 4, p + 8));
    assert.ok(/^[\x20-\x7E]{4}$/.test(nom) && longueur >= 8 && p + longueur <= o.length, `boîte ${nom} à ${p}`);
    liste.push({ nom, position: p, longueur });
    p += longueur;
  }
  return liste;
}

test('AudioSpecificConfig AAC-LC construite comme celle du flux de référence', () => {
  assert.deepEqual([...m4a.configAac(48000, 1)], [...adts.config]);
  assert.deepEqual([...m4a.configAac(44100, 2)], [0x12, 0x10]);
  assert.throws(() => m4a.configAac(12345, 1));
});

test('M4A assemblé : ftyp M4A, moov avant mdat, fin exacte, trames dans mdat, tailles et décalage justes', () => {
  const fichier = m4a.assemblerM4a({ ...adts, debit: 64000 });
  const liste = boites(fichier);
  assert.deepEqual(liste.map((b) => b.nom), ['ftyp', 'moov', 'mdat']);
  assert.equal(String.fromCharCode(...fichier.subarray(8, 12)), 'M4A ');
  const mdat = liste[2];
  assert.equal(liste.at(-1).position + liste.at(-1).longueur, fichier.length);
  const donnees = fichier.subarray(mdat.position + 8);
  assert.deepEqual(donnees.subarray(0, adts.trames[0].length), adts.trames[0]);
  // stco : décalage de la première trame ; stsz : une taille par trame
  const texte = Buffer.from(fichier).toString('latin1');
  const stco = texte.indexOf('stco');
  assert.equal(new DataView(fichier.buffer).getUint32(stco + 12), mdat.position + 8);
  const stsz = texte.indexOf('stsz');
  assert.equal(new DataView(fichier.buffer).getUint32(stsz + 12), adts.trames.length);
  assert.ok(texte.includes('soun') && !/hdlr.{8}vide/s.test(texte), 'piste audio, pas vidéo');
  assert.equal(poids.formatSon(fichier.subarray(0, 12)).nom, 'M4A (AAC)');
  assert.throws(() => m4a.assemblerM4a({ ...adts, trames: [] }));
});

test('M4A assemblé lu par ffprobe : AAC, 48 kHz, mono, une seconde', (t) => {
  try {
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
  } catch {
    t.skip('ffprobe absent');
    return;
  }
  const dossier = mkdtempSync(join(tmpdir(), 'boite-'));
  const chemin = join(dossier, 'essai.m4a');
  writeFileSync(chemin, m4a.assemblerM4a({ ...adts, debit: 64000 }));
  const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', chemin], { encoding: 'utf8' }));
  const flux = info.streams[0];
  assert.equal(flux.codec_name, 'aac');
  assert.equal(Number(flux.sample_rate), 48000);
  assert.equal(flux.channels, 1);
  assert.ok(Math.abs(Number(info.format.duration) - 1) < 0.1, info.format.duration);
  // décodage complet sans erreur
  execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', chemin, '-f', 'null', '-'], { stdio: 'pipe' });
});

test('format reconnu d\'après le contenu, et s\'il est accepté par Pégase', () => {
  const mp3 = new Uint8Array(readFileSync('tests/donnees/la-440.mp3'));
  assert.deepEqual(poids.formatSon(mp3.subarray(0, 12)), { nom: 'MP3', accepte: true, aac: false });
  assert.deepEqual(poids.formatSon(new Uint8Array(readFileSync('tests/donnees/la-440.aac')).subarray(0, 12)), { nom: 'AAC (ADTS)', accepte: false, aac: true });
  const wav = new Uint8Array(12);
  wav.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
  wav.set([...'WAVE'].map((c) => c.charCodeAt(0)), 8);
  assert.equal(poids.formatSon(wav).nom, 'WAV');
  assert.deepEqual(poids.formatSon(new Uint8Array([...'OggS'].map((c) => c.charCodeAt(0)).concat(new Array(8).fill(0)))), { nom: 'Ogg', accepte: false, aac: false });
  assert.equal(poids.formatSon(new Uint8Array(12), 'conte.opus').nom, 'OPUS');
});

test('poids lisibles et estimation AAC', () => {
  assert.equal(poids.poidsLisible(850), '850 o');
  assert.equal(poids.poidsLisible(850_000), '850 Ko');
  assert.equal(poids.poidsLisible(4_210_000), '4,2 Mo');
  assert.equal(poids.poidsLisible(12_600_000), '13 Mo');
  assert.equal(poids.dureeLisible(45.4), '45 s');
  assert.equal(poids.dureeLisible(192), '3 min 12 s');
  assert.equal(poids.dureeLisible(120), '2 min');
  const voix = poids.reglages('aac')[0];
  // 3 min 12 s à 64 kb/s : environ 1,5 Mo
  const estime = poids.poidsEstime(192, voix);
  assert.ok(estime > 1_536_000 && estime < 1_600_000, String(estime));
  // estimation proche du fichier réel (flux de référence, 1 s à 64 kb/s)
  const reel = m4a.assemblerM4a({ ...adts, debit: 64000 }).length;
  assert.ok(Math.abs(poids.poidsEstime(1, voix) - reel) / reel < 0.25, `${poids.poidsEstime(1, voix)} / ${reel}`);
  assert.equal(poids.ecart(4_200_000, 1_400_000), '−67 %');
  assert.equal(poids.ecart(100, 105), '+5 %');
});
