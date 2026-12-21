import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureFullMessage, parseUiNodes, buttonCenter, scrollState } from '../scripts/lib/full-capture.mjs';
import { validateManifest } from '../site/lib/manifest.mjs';
import { fakeAdb, png, manifest } from './fixtures.mjs';

// Current Gmail exposes an unnamed WebView inside its conversation container.
const page = '<hierarchy><node resource-id="com.google.android.gm:id/conversation_view"/><node class="android.webkit.WebView" package="com.google.android.gm"/><node resource-id="com.google.android.gm:id/subject_and_folder_view"/></hierarchy>';
const overlay = (enabled) => '<hierarchy><node resource-id="com.samsung.android.app.smartcapture:id/screenshot_layout"/><node resource-id="com.samsung.android.app.smartcapture:id/tool_button_scroll_container" enabled="' + enabled + '" bounds="[183,2124][394,2234]"/></hierarchy>';

async function setup(t, trees) {
  const root = await mkdtemp(join(tmpdir(), 'mailframe-full-')); t.after(() => rm(root, { recursive: true, force: true }));
  let xml = page, dump = 0, created = false;
  const commands = [];
  const base = fakeAdb();
  const adb = async (args, options) => {
    const command = args.join(' '); commands.push(command);
    if (command.endsWith('settings get global stay_on_while_plugged_in')) return '0';
    if (command.includes('settings put global stay_on_while_plugged_in')) return '';
    if (command.includes('uiautomator dump')) { xml = trees[dump++] ?? trees.at(-1); return 'dumped'; }
    if (command.includes('exec-out cat /data/local/tmp/')) return xml;
    if (command.includes('shell rm -f /data/local/tmp/')) return '';
    if (command.includes('shell ls -1t')) return created ? 'Screenshot_test_Gmail.jpg\nScreenshot_old_Gmail.jpg' : 'Screenshot_old_Gmail.jpg';
    if (command.endsWith('shell input keyevent 120')) { created = true; return ''; }
    if (command.includes('shell input ')) return '';
    if (command.includes('exec-out cat /sdcard/')) return Buffer.from('native-image-fixture');
    return base(args, options);
  };
  const processImage = async (_root, operation, _input, args) => {
    if (operation === 'compare') return { difference: 0 };
    if (operation === 'info') return { width: 1080, height: 7000, format: 'JPEG' };
    if (operation === 'png') { await writeFile(args[1], png); return {}; }
    throw new Error(operation);
  };
  return { root, adb, commands, processImage, serial: 'PRIVATE_SERIAL', id: 'native-test', screen: { width: 1080, height: 2400 }, pause: async () => {} };
}

test('native capture requires a stable top and confirmed scroll end before returning a result', async (t) => {
  const options = await setup(t, [page, page, overlay(true), overlay(true), overlay(false), overlay(false)]);
  const result = await captureFullMessage(options);
  assert.deepEqual(result.png, png);
  assert.equal(result.scrollCapture.steps, 2);
  assert.equal(result.scrollCapture.endVerified, true);
  assert.equal(result.scrollCapture.startVerified, true);
  assert.equal(options.commands.filter((c) => c.includes('shell input tap')).length, 2);
  assert.ok(options.commands.some((c) => c.endsWith('shell input keyevent 4')));
  assert.ok(options.commands.at(-1).endsWith('settings put global stay_on_while_plugged_in 0'));
});

test('a capture limit is an explicit failure rather than a false full message', async (t) => {
  const options = await setup(t, [page, page, overlay(true), overlay(true)]);
  await assert.rejects(captureFullMessage({ ...options, maxSteps: 1 }), /предел прокрутки/);
  assert.ok(options.commands.at(-1).endsWith('settings put global stay_on_while_plugged_in 0'));
});

test('a disappearing native overlay is not treated as reaching the end', async (t) => {
  const options = await setup(t, [page, page, overlay(true), page]);
  await assert.rejects(captureFullMessage(options), /прервался/);
});

test('an inbox does not qualify as an opened message even with Gmail in foreground', async (t) => {
  const options = await setup(t, ['<hierarchy><node resource-id="com.google.android.gm:id/thread_list_view"/></hierarchy>']);
  await assert.rejects(captureFullMessage(options), /само письмо/);
  assert.equal(options.commands.some((c) => c.endsWith('shell input keyevent 120')), false);
  assert.ok(options.commands.at(-1).endsWith('settings put global stay_on_while_plugged_in 0'));
});

test('native buttons use observed bounds and explicit enabled state', () => {
  const state = scrollState(parseUiNodes(overlay(true)));
  assert.equal(state.canScroll, true); assert.deepEqual(buttonCenter(state.button), [288, 2179]);
  assert.equal(scrollState(parseUiNodes(overlay(false))).ended, true);
  assert.equal(scrollState(parseUiNodes(page)).ended, false);
  assert.throws(() => buttonCenter({ bounds: '[-1,0][5,6]' }), /границы/);
});

test('a full-message manifest needs verified completeness and supports tall screenshots', () => {
  const input = manifest(); input.capture.extent = 'full-message'; input.capture.image.height = 20000;
  assert.throws(() => validateManifest(input), /не подтверждена/);
  input.capture.scrollCapture = { engine: 'samsung-smart-capture', steps: 3, startVerified: true, endVerified: true, originalFormat: 'JPEG' };
  validateManifest(input);
  input.capture.scrollCapture.endVerified = false; assert.throws(() => validateManifest(input), /не подтверждена/);
});
