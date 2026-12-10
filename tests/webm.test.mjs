import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compiler } from './compiler.mjs';
import { lireOgg } from './ogg.mjs';

const { webm, poids } = await compiler('src/audio/webm.ts', 'src/audio/poids.ts');
const reference = lireOgg(readFileSync(join(import.meta.dirname, 'donnees', 'la-440.opus')));
// paquets de 20 ms (ffmpeg, libopus par défaut)
const flux = { canaux: 1, config: reference.config, trames: reference.trames.map((octets) => ({ octets, duree: 20000 })) };

function ffprobe(octets, ...options) {
  const dossier = mkdtempSync(join(tmpdir(), 'webm-'));
  writeFileSync(join(dossier, 'son.webm'), octets);
  try {
    return execFileSync('ffprobe', ['-v', 'error', ...options, join(dossier, 'son.webm')], { encoding: 'utf8' });
  } catch (erreur) {
    if (erreur.code === 'ENOENT') return null;
    throw erreur;
  }
}

test('OpusHead construit comme celui de l\'encodeur (pré-saut, fréquence)', () => {
  assert.deepEqual([...webm.configOpus(1)], [79, 112, 117, 115, 72, 101, 97, 100, 1, 1, 56, 1, 128, 187, 0, 0, 0, 0, 0]);
  assert.equal(webm.configOpus(2)[9], 2);
});

test('WebM assemblé : EBML « webm », segment de taille exacte, piste A_OPUS, trames intactes', () => {
  const octets = webm.assemblerWebm(flux);
  assert.deepEqual([...octets.subarray(0, 4)], [0x1a, 0x45, 0xdf, 0xa3]);
  const t = Buffer.from(octets);
  assert.ok(t.includes('webm') && t.includes('A_OPUS') && t.includes('OpusHead'));
  // taille du segment sur 8 octets : jusqu'à la fin du fichier
  const s = t.indexOf(Buffer.from([0x18, 0x53, 0x80, 0x67]));
  assert.equal(t.readUInt8(s + 4), 0x01);
  assert.equal(Number(t.readBigUInt64BE(s + 4) & 0x00ffffffffffffffn), t.length - (s + 12));
  for (const tr of reference.trames.slice(0, 5)) assert.ok(t.includes(Buffer.from(tr)));
});

test('WebM assemblé lu par ffprobe et décodé par ffmpeg : Opus, 48 kHz, mono, une seconde', (contexte) => {
  const octets = webm.assemblerWebm(flux);
  const sortie = ffprobe(octets, '-show_entries', 'stream=codec_name,sample_rate,channels:format=duration,format_name', '-of', 'json');
  if (sortie === null) return contexte.skip('ffprobe absent');
  const r = JSON.parse(sortie);
  assert.equal(r.streams[0].codec_name, 'opus');
  assert.equal(r.streams[0].sample_rate, '48000');
  assert.equal(r.streams[0].channels, 1);
  assert.match(r.format.format_name, /webm/);
  assert.ok(Math.abs(Number(r.format.duration) - 1) < 0.05, r.format.duration);
  const dossier = mkdtempSync(join(tmpdir(), 'webm-'));
  writeFileSync(join(dossier, 'son.webm'), octets);
  execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', join(dossier, 'son.webm'), '-f', 'null', '-'], { stdio: 'pipe' });
});

test('longues durées : grappes de 10 s au plus, index (Cues) qui pointe sur chaque grappe', (contexte) => {
  // environ 25 s : les trames de référence (un peu plus d'une seconde) répétées
  const long = { ...flux, trames: Array.from({ length: 25 }, () => flux.trames).flat() };
  const octets = webm.assemblerWebm(long);
  const t = Buffer.from(octets);
  let grappes = 0;
  for (let i = t.indexOf(Buffer.from([0x1f, 0x43, 0xb6, 0x75])); i >= 0; i = t.indexOf(Buffer.from([0x1f, 0x43, 0xb6, 0x75]), i + 1)) grappes++;
  assert.equal(grappes, 3);
  const sortie = ffprobe(octets, '-show_entries', 'format=duration', '-of', 'csv=p=0');
  if (sortie === null) return contexte.skip('ffprobe absent');
  const attendu = long.trames.length * 0.02 - 312 / 48000;
  assert.ok(Math.abs(Number(sortie) - attendu) < 0.01, `${sortie} / ${attendu}`);
  // déplacement au milieu du son
  const dossier = mkdtempSync(join(tmpdir(), 'webm-'));
  writeFileSync(join(dossier, 'long.webm'), octets);
  execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-ss', '17', '-i', join(dossier, 'long.webm'), '-f', 'null', '-'], { stdio: 'pipe' });
});

test('estimation du poids en Opus proche du fichier réel', () => {
  const voix = poids.reglages('opus')[0];
  assert.equal(voix.debit, 32000);
  const reel = webm.assemblerWebm(flux).length;
  const estime = poids.poidsEstime(1, voix);
  assert.ok(Math.abs(estime - reel) / reel < 0.3, `${estime} / ${reel}`);
  // 3 min 12 s de voix : environ 840 Ko en Opus, contre 1,5 Mo en AAC
  assert.ok(poids.poidsEstime(192, voix) < 0.6 * poids.poidsEstime(192, poids.reglages('aac')[0]));
});
