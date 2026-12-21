export const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jA1cAAAAASUVORK5CYII=', 'base64');

export function manifest() {
  return { schemaVersion: 1, status: 'ready', capture: { id: 'test-capture', testId: 'test-test-capture', jobId: 'job-test-capture', theme: null, source: 'adb', mode: 'manual-open', capturedAt: '2026-12-21T10:00:00.000Z',
    client: { name: 'Gmail', packageName: 'com.google.android.gm', version: 'test-version' },
    device: { manufacturer: 'samsung', model: 'SM-A525F', displayName: 'Samsung Galaxy A52', os: 'Android', osVersion: '14', oneUiVersion: '6.1' },
    image: { path: 'captures/test-capture.png', width: 1, height: 1 } } };
}

export function fakeAdb(overrides = {}) {
  return async (args, options) => {
    const command = args.join(' ');
    if (overrides[command] !== undefined) return overrides[command];
    if (command === 'devices -l') return 'List of devices attached\nPRIVATE_SERIAL device product:a52 model:SM_A525F transport_id:1';
    if (args.includes('screencap')) { if (!options.binary) throw new Error('PNG must be binary'); return png; }
    if (command.endsWith('ro.product.manufacturer')) return 'samsung';
    if (command.endsWith('ro.product.model')) return 'SM-A525F';
    if (command.endsWith('ro.build.version.release')) return '14';
    if (command.endsWith('ro.build.version.oneui')) return '60100';
    if (command.endsWith('dumpsys package com.google.android.gm')) return 'versionName=test-version';
    if (command.endsWith('dumpsys activity activities')) return 'topResumedActivity=ActivityRecord{ a u0 com.google.android.gm/.ConversationListActivity t1}';
    if (command.endsWith('dumpsys window windows')) return 'Window list without focus fields on Samsung One UI 6.1';
    if (command.endsWith('dumpsys window')) return 'mCurrentFocus=Window{ a u0 com.google.android.gm/.ConversationListActivity }';
    throw new Error('Unexpected ADB command: ' + command);
  };
}
