import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from '../scripts/lib/build.mjs';
import { manifest, png } from './fixtures.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('a plain build contains a working project-relative viewer without a fake capture', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'mailframe-build-')); t.after(() => rm(temp, { recursive: true, force: true }));
  const outputDir = join(temp, 'dist');
  await buildSite({ root, outputDir });
  const metadata = JSON.parse(await readFile(join(outputDir, 'data/latest.json'), 'utf8'));
  assert.equal(metadata.status, 'empty'); assert.equal(metadata.capture, null);
  const html = await readFile(join(outputDir, 'index.html'), 'utf8');
  for (const match of html.matchAll(/(?:href|src)="(\.\/[^"#]+)"/g)) await access(resolve(outputDir, match[1]));
});

test('capture packaging includes image bytes and strips private extra metadata', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'mailframe-package-')); t.after(() => rm(temp, { recursive: true, force: true }));
  const input = manifest(); input.capture.device.serial = 'PRIVATE_SERIAL'; input.privateValue = 'PRIVATE_VALUE';
  input.capture.extent = 'full-message';
  input.capture.scrollCapture = { engine: 'samsung-smart-capture', steps: 2, startVerified: true, endVerified: true, originalFormat: 'JPEG', privateValue: 'PRIVATE_SCROLL_VALUE' };
  await mkdir(join(temp, 'captures')); await writeFile(join(temp, input.capture.image.path), png);
  await writeFile(join(temp, 'latest.json'), JSON.stringify(input));
  const outputDir = join(temp, 'dist');
  await buildSite({ root, outputDir, capturePath: join(temp, 'latest.json'), repository: 'Coopersino/mailframe' });
  const json = await readFile(join(outputDir, 'data/latest.json'), 'utf8');
  assert.equal(json.includes('PRIVATE'), false);
  assert.equal(JSON.parse(json).capture.extent, 'full-message');
  assert.equal(JSON.parse(json).capture.scrollCapture.endVerified, true);
  assert.deepEqual(await readFile(join(outputDir, input.capture.image.path)), png);
  assert.equal(JSON.parse(await readFile(join(outputDir, 'config.json'), 'utf8')).repository, 'Coopersino/mailframe');
});

test('a bad capture fails before replacing a previously built site', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'mailframe-build-fail-')); t.after(() => rm(temp, { recursive: true, force: true }));
  const outputDir = join(temp, 'dist'); await mkdir(outputDir); await writeFile(join(outputDir, 'keep.txt'), 'keep');
  const input = manifest(); input.capture.image.width = 2;
  await mkdir(join(temp, 'captures')); await writeFile(join(temp, input.capture.image.path), png); await writeFile(join(temp, 'latest.json'), JSON.stringify(input));
  await assert.rejects(buildSite({ root, outputDir, capturePath: join(temp, 'latest.json') }), /Разрешение/);
  assert.equal(await readFile(join(outputDir, 'keep.txt'), 'utf8'), 'keep');
});
