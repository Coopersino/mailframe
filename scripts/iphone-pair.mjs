import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
try {
  const python = process.env.MAILFRAME_IOS_PYTHON || resolve(root, '.local/ios-venv/bin/python');
  const { stdout } = await promisify(execFile)('/usr/sbin/sysctl', ['-n', 'hw.model']);
  console.log('На iPhone: включите режим разработчика, откройте Настройки → Разработчик → Сопряжённые компьютеры и выберите Mailframe. Ожидание до 3 минут.');
  const child = spawn(python, ['-m', 'pymobiledevice3', '--no-color', 'remote', 'pair-host', '--name', 'Mailframe', '--model', stdout.trim(), '--timeout', '180'], {
    cwd: root, env: { ...process.env, XDG_DATA_HOME: resolve(root, '.local/ios-data') }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buffer = '';
  child.stdout.on('data', (data) => {
    buffer += data.toString();
    const lines = buffer.split('\n'); buffer = lines.pop();
    for (const line of lines) {
      const pin = /Enter this code on your device:\s*(\d{6})/.exec(line)?.[1];
      if (pin) console.log('Введите на iPhone одноразовый код: ' + pin);
    }
  });
  // Avoid printing device identifiers or pairing material from the library's logs.
  child.stderr.resume();
  const stop = () => child.kill('SIGTERM');
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  child.on('error', () => { console.error('Не удалось запустить сопряжение. См. docs/IPHONE.md.'); process.exitCode = 1; });
  child.on('close', (code) => {
    process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop);
    if (code === 0) console.log('Сопряжение завершено. Проверка: npm run iphone -- --probe --wifi');
    else { console.error('Сопряжение не завершено. Проверьте раздел разработчика, одну Wi-Fi сеть и подтверждение на iPhone.'); process.exitCode = 1; }
  });
} catch { console.error('Сопряжение требует macOS и подготовленного Python. См. docs/IPHONE.md.'); process.exitCode = 1; }
