import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureSamsung } from '../scripts/lib/capture.mjs';
import { parseDevices, selectDevice, parseOneUi, readDevice } from '../scripts/lib/adb.mjs';
import { inspectPng } from '../scripts/lib/png.mjs';
import { validateManifest } from '../site/lib/manifest.mjs';
import { png, manifest, fakeAdb } from './fixtures.mjs';

test('a real-device adapter preserves PNG bytes and records measured metadata without serial', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'mailframe-capture-')); t.after(() => rm(root, { recursive: true, force: true }));
  const result = await captureSamsung({ adb: fakeAdb(), root, id: 'test-capture', now: () => new Date('2026-12-21T10:00:00Z') });
  assert.deepEqual(result, manifest());
  assert.deepEqual(await readFile(join(root, 'artifacts/captures/test-capture.png')), png);
  const metadata = await readFile(join(root, 'artifacts/latest.json'), 'utf8');
  assert.equal(metadata.includes('PRIVATE_SERIAL'), false);
  await assert.rejects(access(join(root, '.local/capture.lock')));
});

test('an unrelated foreground app does not overwrite the last successful result', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'mailframe-failure-')); t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'artifacts')); await writeFile(join(root, 'artifacts/latest.json'), 'previous-result');
  const adb = fakeAdb({ '-s PRIVATE_SERIAL shell dumpsys activity activities': 'topResumedActivity=ActivityRecord{com.android.settings/.Settings}' });
  await assert.rejects(captureSamsung({ adb, root }), /Откройте нужное письмо/);
  assert.equal(await readFile(join(root, 'artifacts/latest.json'), 'utf8'), 'previous-result');
  await assert.rejects(access(join(root, '.local/capture.lock')));
});

test('parallel capture of the phone is refused', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'mailframe-lock-')); t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, '.local/capture.lock'), { recursive: true });
  await assert.rejects(captureSamsung({ adb: fakeAdb(), root }), /уже выполняется/);
  await access(join(root, '.local/capture.lock'));
});

test('a lock screen or a covering system window is not captured as Gmail', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'mailframe-focus-')); t.after(() => rm(root, { recursive: true, force: true }));
  const adb = fakeAdb({ '-s PRIVATE_SERIAL shell dumpsys window windows': 'mCurrentFocus=Window{ a u0 com.android.systemui/.StatusBar }' });
  await assert.rejects(captureSamsung({ adb, root }), /перекрыто или телефон заблокирован/);
  await assert.rejects(access(join(root, 'artifacts/latest.json')));
});

test('unauthorized and ambiguous devices require an explicit safe choice', () => {
  const devices = parseDevices('List of devices attached\na unauthorized\nb device model:SM_A525F');
  assert.throws(() => selectDevice(devices), /несколько/);
  assert.throws(() => selectDevice(devices, 'a'), /недоступен/);
  assert.equal(selectDevice(devices, 'b').serial, 'b');
  assert.throws(() => selectDevice([]), /не подключён/);
});

test('only the expected physical Samsung model is accepted', async () => {
  await assert.rejects(readDevice(fakeAdb({ '-s PRIVATE_SERIAL shell getprop ro.product.model': 'Pixel 8' }), 'PRIVATE_SERIAL'), /другое устройство/);
});

test('One UI is decoded from the device, absent values stay unknown', () => {
  assert.equal(parseOneUi('60100'), '6.1'); assert.equal(parseOneUi('60101'), '6.1.1'); assert.equal(parseOneUi(''), null);
});

test('truncated and non-PNG captures are rejected', () => {
  assert.deepEqual(inspectPng(png), { width: 1, height: 1 });
  assert.throws(() => inspectPng(Buffer.from('permission denied')), /PNG/);
  assert.throws(() => inspectPng(png.subarray(0, -4)), /PNG/);
});

test('public manifest rejects paths outside the capture directory and wrong provenance', () => {
  assert.deepEqual(validateManifest({ schemaVersion: 1, status: 'empty', capture: null }).status, 'empty');
  for (const path of ['../private.png', 'https://example.com/a.png', 'captures/../a.png']) {
    const input = manifest(); input.capture.image.path = path; assert.throws(() => validateManifest(input), /путь/);
  }
  const input = manifest(); input.capture.source = 'fake'; assert.throws(() => validateManifest(input), /способ/);
});
