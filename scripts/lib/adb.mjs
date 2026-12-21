import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access } from 'node:fs/promises';
import { resolve } from 'node:path';

const exec = promisify(execFile);
export const GMAIL_PACKAGE = 'com.google.android.gm';

export async function adbPath(root) {
  const candidates = [process.env.ADB_PATH, resolve(root, '.tools/platform-tools/adb'), process.env.ANDROID_HOME && resolve(process.env.ANDROID_HOME, 'platform-tools/adb'), process.env.ANDROID_SDK_ROOT && resolve(process.env.ANDROID_SDK_ROOT, 'platform-tools/adb')].filter(Boolean);
  for (const candidate of candidates) { try { await access(candidate); return candidate; } catch {} }
  return 'adb';
}

export function makeAdb(executable) {
  return async (args, { binary = false } = {}) => {
    try {
      const { stdout } = await exec(executable, args, { encoding: binary ? 'buffer' : 'utf8', timeout: 20000, maxBuffer: 24 * 1024 * 1024, windowsHide: true });
      return binary ? stdout : stdout.trim();
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error('ADB не найден. Установите Android SDK Platform Tools или задайте ADB_PATH. См. docs/MVP.md.');
      if (error.killed) throw new Error('Телефон не ответил на ADB за 20 секунд. Проверьте USB и разрешение отладки.');
      throw new Error('Команда ADB не выполнена. Проверьте подключение и разрешение отладки на телефоне.');
    }
  };
}

export function parseDevices(output) {
  return output.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('List of devices') && !line.startsWith('*')).map((line) => {
    const [serial, state, ...rest] = line.split(/\s+/);
    return { serial, state, model: rest.find((part) => part.startsWith('model:'))?.slice(6) ?? null };
  });
}

export function selectDevice(devices, requested) {
  if (requested) {
    const device = devices.find((item) => item.serial === requested);
    if (!device) throw new Error('Указанный телефон не найден. Проверьте npm run devices.');
    if (device.state !== 'device') throw new Error('Телефон недоступен: ' + device.state + '. Разблокируйте его и разрешите USB-отладку.');
    return device;
  }
  if (devices.length === 0) throw new Error('Телефон не подключён. Подключите Samsung по USB и разрешите отладку.');
  if (devices.length !== 1) throw new Error('Найдено несколько устройств. Выберите Samsung явно: --serial ИДЕНТИФИКАТОР.');
  if (devices[0].state !== 'device') throw new Error('Разрешите USB-отладку на телефоне; состояние: ' + devices[0].state + '.');
  return devices[0];
}

export function parseOneUi(raw) {
  if (!/^\d{5,6}$/.test(raw)) return null;
  const number = Number(raw), major = Math.floor(number / 10000), minor = Math.floor(number / 100) % 100, patch = number % 100;
  return major + '.' + minor + (patch ? '.' + patch : '');
}

export async function readDevice(adb, serial) {
  const shell = (...args) => adb(['-s', serial, 'shell', ...args]);
  const [manufacturer, model, osVersion, oneUi, packageInfo] = await Promise.all([
    shell('getprop', 'ro.product.manufacturer'), shell('getprop', 'ro.product.model'),
    shell('getprop', 'ro.build.version.release'), shell('getprop', 'ro.build.version.oneui'),
    shell('dumpsys', 'package', GMAIL_PACKAGE),
  ]);
  if (manufacturer.toLowerCase() !== 'samsung' || !/^SM-A52[56]/i.test(model)) throw new Error('Этот MVP рассчитан на Samsung Galaxy A52/A52 5G. Обнаружено другое устройство: ' + model + '.');
  const version = packageInfo.match(/\bversionName=([^\s]+)/)?.[1];
  if (!version) throw new Error('Не удалось определить установленную версию Gmail. Проверьте приложение на Samsung.');
  return {
    device: { manufacturer, model, displayName: /SM-A526/i.test(model) ? 'Samsung Galaxy A52 5G' : 'Samsung Galaxy A52', os: 'Android', osVersion, oneUiVersion: parseOneUi(oneUi) },
    client: { name: 'Gmail', packageName: GMAIL_PACKAGE, version },
  };
}

export async function assertGmailForeground(adb, serial) {
  const activity = await adb(['-s', serial, 'shell', 'dumpsys', 'activity', 'activities']);
  const resumed = activity.split('\n').filter((line) => /(?:mResumedActivity|topResumedActivity)/.test(line));
  if (!resumed.some((line) => /\bcom\.google\.android\.gm\//.test(line))) throw new Error('Откройте нужное письмо в Gmail на разблокированном Samsung и повторите захват.');
  // Samsung One UI 6.1 exposes mCurrentFocus in the full dump, not the windows subcommand.
  const windows = await adb(['-s', serial, 'shell', 'dumpsys', 'window']);
  const focus = windows.split('\n').find((line) => line.includes('mCurrentFocus='));
  if (!focus || !/\bcom\.google\.android\.gm\//.test(focus)) throw new Error('Окно Gmail перекрыто или телефон заблокирован. Разблокируйте Samsung и откройте письмо.');
}
