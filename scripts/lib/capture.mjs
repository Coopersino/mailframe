import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, rename, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseDevices, selectDevice, readDevice, assertGmailForeground } from './adb.mjs';
import { inspectPng } from './png.mjs';
import { validateManifest } from '../../site/lib/manifest.mjs';
import { captureFullMessage } from './full-capture.mjs';

export async function captureSamsung({ adb, root, serial, full = false, progress, now = () => new Date(), id = randomUUID() }) {
  const lock = resolve(root, '.local/capture.lock');
  await mkdir(resolve(root, '.local'), { recursive: true });
  try { await mkdir(lock); } catch (error) { if (error.code === 'EEXIST') throw new Error('Захват уже выполняется. Если процесс аварийно завершён, удалите .local/capture.lock после проверки.'); throw error; }
  try {
    const selected = selectDevice(parseDevices(await adb(['devices', '-l'])), serial);
    if (selected.serial.startsWith('emulator-')) throw new Error('Для этого MVP нужен настоящий Samsung, а не эмулятор.');
    const profile = await readDevice(adb, selected.serial);
    await assertGmailForeground(adb, selected.serial);
    let png = await adb(['-s', selected.serial, 'exec-out', 'screencap', '-p'], { binary: true });
    let scrollCapture;
    if (full) {
      const result = await captureFullMessage({ adb, serial: selected.serial, root, id, screen: inspectPng(png), progress });
      png = result.png;
      scrollCapture = result.scrollCapture;
    }
    const dimensions = inspectPng(png);
    await assertGmailForeground(adb, selected.serial);
    const imagePath = 'captures/' + id + '.png';
    const manifest = validateManifest({ schemaVersion: 1, status: 'ready', capture: { id, testId: 'test-' + id, jobId: 'job-' + id, theme: null, source: 'adb', mode: 'manual-open', ...(full ? { extent: 'full-message', scrollCapture } : {}), capturedAt: now().toISOString(), ...profile, image: { path: imagePath, ...dimensions } } });
    await mkdir(resolve(root, 'artifacts/captures'), { recursive: true });
    await writeFile(resolve(root, 'artifacts', imagePath), png, { flag: 'wx' });
    const temporary = resolve(root, 'artifacts/latest-' + id + '.json');
    await writeFile(temporary, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
    await rename(temporary, resolve(root, 'artifacts/latest.json'));
    return manifest;
  } finally { await rm(lock, { recursive: true, force: true }); }
}
