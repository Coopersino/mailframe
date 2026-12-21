import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { inspectPng } from './png.mjs';
import { validateManifest } from '../../site/lib/manifest.mjs';

const exec = promisify(execFile);
export async function makeIosBridge(root) {
  let python = process.env.MAILFRAME_IOS_PYTHON || resolve(root, '.local/ios-venv/bin/python');
  if (!process.env.MAILFRAME_IOS_PYTHON) { try { await access(python); } catch { python = 'python3'; } }
  return async (operation, { udid, output, wifi = false } = {}) => {
    const args = [resolve(root, 'scripts/ios_bridge.py'), operation];
    if (udid) args.push('--udid', udid);
    if (wifi) args.push('--wifi');
    if (output) args.push('--output', output);
    try {
      const { stdout } = await exec(python, args, { timeout: 105000, maxBuffer: 1024 * 1024, cwd: root });
      const result = JSON.parse(stdout);
      if (!result.ok) throw new Error(result.message || 'Не удалось получить данные iPhone.');
      return result;
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error('Python для iPhone не найден. См. docs/IPHONE.md.');
      if (error.killed) throw new Error('iPhone не ответил вовремя; предыдущий результат сохранён.');
      if (error.stdout !== undefined || error.stderr !== undefined) throw new Error('Не удалось запустить адаптер iPhone. См. docs/IPHONE.md.');
      throw error;
    }
  };
}

export async function captureIphone({ root, bridge, udid, wifi = false, gmailOpen = false, full = false, now = () => new Date(), id = randomUUID() }) {
  if (full) throw new Error('Полный захват iPhone ещё не подтверждён. Доступен только текущий экран.');
  if (!gmailOpen) throw new Error('Откройте тестовое письмо Gmail на iPhone и подтвердите это флагом --gmail-open. Активное приложение автоматически не проверяется.');
  const lock = resolve(root, '.local/iphone-capture.lock');
  await mkdir(resolve(root, '.local'), { recursive: true });
  try { await mkdir(lock); } catch (error) { if (error.code === 'EEXIST') throw new Error('Захват iPhone уже выполняется.'); throw error; }
  const temporaryPng = resolve(root, '.local/iphone-' + id + '.png');
  try {
    const result = await bridge('capture', { udid, wifi, output: temporaryPng });
    if (result.locked || !result.developerMode) throw new Error('iPhone должен быть разблокирован, режим разработчика должен быть включён.');
    if (result.profile?.device?.model !== 'iPhone13,2') throw new Error('Требуется iPhone 12.');
    const png = await readFile(temporaryPng), image = { path: 'captures/' + id + '.png', ...inspectPng(png) };
    const manifest = validateManifest({ schemaVersion: 1, status: 'ready', capture: {
      id, testId: 'test-' + id, jobId: 'job-' + id, theme: null, source: 'pymobiledevice3', mode: 'manual-open', extent: 'viewport', appVerification: 'owner-confirmed', capturedAt: now().toISOString(),
      device: { manufacturer: 'Apple', model: result.profile.device.model, displayName: 'iPhone 12', os: 'iOS', osVersion: result.profile.device.osVersion, oneUiVersion: null },
      client: { name: 'Gmail', packageName: result.profile.client.packageName, version: result.profile.client.version }, image,
    } });
    await mkdir(resolve(root, 'artifacts/captures'), { recursive: true });
    await writeFile(resolve(root, 'artifacts', image.path), png, { flag: 'wx' });
    const temporaryManifest = resolve(root, 'artifacts/iphone-' + id + '.json');
    await writeFile(temporaryManifest, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
    await rename(temporaryManifest, resolve(root, 'artifacts/iphone.json'));
    return manifest;
  } finally { await rm(temporaryPng, { force: true }); await rm(lock, { recursive: true, force: true }); }
}
