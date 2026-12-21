import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { captureIphone } from '../scripts/lib/ios.mjs';
import { validateManifest } from '../site/lib/manifest.mjs';
import { buildSite } from '../scripts/lib/build.mjs';
import { manifest, png } from './fixtures.mjs';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
function profile() { return { device: { manufacturer: 'Apple', model: 'iPhone13,2', displayName: 'iPhone 12', os: 'iOS', osVersion: 'test-ios-version', oneUiVersion: null, udid: 'PRIVATE_UDID' }, client: { name: 'Gmail', packageName: 'com.google.Gmail', version: 'test-gmail-version' } }; }
async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'mailframe-ios-')); t.after(() => rm(root, { recursive: true, force: true }));
  return { root, gmailOpen: true, id: 'iphone-fixture', bridge: async (_op, { output }) => { await writeFile(output, png); return { profile: profile(), locked: false, developerMode: true }; } };
}

test('iPhone capture preserves bytes and measured metadata without replacing Samsung or exposing UDID', async (t) => {
  const options = await setup(t);
  const bridge = options.bridge; options.wifi = true;
  options.bridge = async (operation, args) => { assert.equal(args.wifi, true); return bridge(operation, args); };
  await mkdir(join(options.root, 'artifacts')); await writeFile(join(options.root, 'artifacts/latest.json'), 'samsung-result');
  const result = await captureIphone(options);
  assert.equal(result.capture.device.osVersion, 'test-ios-version');
  assert.equal(result.capture.client.version, 'test-gmail-version');
  assert.equal(result.capture.extent, 'viewport'); assert.equal(result.capture.appVerification, 'owner-confirmed');
  assert.equal(await readFile(join(options.root, 'artifacts/latest.json'), 'utf8'), 'samsung-result');
  assert.equal((await readFile(join(options.root, 'artifacts/iphone.json'), 'utf8')).includes('PRIVATE'), false);
  assert.deepEqual(await readFile(join(options.root, 'artifacts', result.capture.image.path)), png);
  await assert.rejects(access(join(options.root, '.local/iphone-capture.lock')));
});

test('iPhone capture rejects missing owner confirmation and unsupported full mode before contacting the phone', async (t) => {
  const options = await setup(t); let called = false; options.bridge = async () => { called = true; };
  await assert.rejects(captureIphone({ ...options, gmailOpen: false }), /--gmail-open/);
  await assert.rejects(captureIphone({ ...options, full: true }), /Полный захват/);
  assert.equal(called, false);
});

test('a locked phone, damaged PNG and disconnected phone preserve the previous iPhone result and release its lock', async (t) => {
  for (const failure of ['locked', 'invalid-png', 'disconnected']) {
    const options = await setup(t);
    await mkdir(join(options.root, 'artifacts')); await writeFile(join(options.root, 'artifacts/iphone.json'), 'previous-iphone');
    options.bridge = async (_op, { output }) => {
      if (failure === 'disconnected') throw new Error('disconnected');
      await writeFile(output, failure === 'invalid-png' ? Buffer.from('not a PNG') : png);
      return { profile: profile(), locked: failure === 'locked', developerMode: true };
    };
    await assert.rejects(captureIphone(options));
    assert.equal(await readFile(join(options.root, 'artifacts/iphone.json'), 'utf8'), 'previous-iphone');
    await assert.rejects(access(join(options.root, '.local/iphone-capture.lock')));
    await assert.rejects(access(join(options.root, '.local/iphone-iphone-fixture.png')));
  }
});

test('the same iPhone refuses a second capture while the Android lock does not block it', async (t) => {
  const options = await setup(t);
  await mkdir(join(options.root, '.local/iphone-capture.lock'), { recursive: true });
  await assert.rejects(captureIphone(options), /уже выполняется/);
  await rm(join(options.root, '.local/iphone-capture.lock'), { recursive: true });
  await mkdir(join(options.root, '.local/capture.lock'));
  await captureIphone(options);
});

test('iOS manifests require the iOS Gmail bundle, owner confirmation and an honest viewport extent', async (t) => {
  const options = await setup(t); const good = await captureIphone(options);
  validateManifest(good);
  for (const mutate of [m => { m.capture.source = 'adb'; }, m => { m.capture.client.packageName = 'com.google.android.gm'; }, m => { delete m.capture.appVerification; }, m => { m.capture.extent = 'full-message'; }]) {
    const input = structuredClone(good); mutate(input); assert.throws(() => validateManifest(input));
  }
});

test('one static build packages Samsung and iPhone separately, and missing iPhone stays empty', async (t) => {
  const options = await setup(t); const ios = await captureIphone(options), android = manifest();
  await writeFile(join(options.root, 'artifacts/captures/test-capture.png'), png);
  await writeFile(join(options.root, 'artifacts/latest.json'), JSON.stringify(android));
  const outputDir = join(options.root, 'dist');
  await buildSite({ root: project, outputDir, capturePaths: [join(options.root, 'artifacts/latest.json'), join(options.root, 'artifacts/iphone.json')] });
  assert.equal(JSON.parse(await readFile(join(outputDir, 'data/latest.json'))).capture.device.os, 'Android');
  assert.equal(JSON.parse(await readFile(join(outputDir, 'data/iphone.json'))).capture.device.os, 'iOS');
  assert.deepEqual(await readFile(join(outputDir, ios.capture.image.path)), png);
  await assert.rejects(buildSite({ root: project, outputDir, capturePaths: [join(options.root, 'artifacts/iphone.json'), join(options.root, 'artifacts/iphone.json')] }), /Повторное/);
  assert.equal(JSON.parse(await readFile(join(outputDir, 'data/iphone.json'))).capture.device.os, 'iOS');
  await buildSite({ root: project, outputDir, capturePath: join(options.root, 'artifacts/latest.json') });
  assert.equal(JSON.parse(await readFile(join(outputDir, 'data/iphone.json'))).status, 'empty');
});
