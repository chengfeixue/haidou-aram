'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  compareVersions,
  parseVersion,
  pickWindowsAsset,
} = require('../src/main/updater');

test('parses and compares semantic versions cleanly', () => {
  assert.deepEqual(parseVersion('v2.1.3'), [2, 1, 3]);
  assert.deepEqual(parseVersion('2.0.0-beta.1'), [2, 0, 0]);
  assert.equal(compareVersions('2.1.0', '2.0.9'), 1);
  assert.equal(compareVersions('v2.0.1', '2.0.0'), 1);
  assert.equal(compareVersions('2.0.0', '2.0.0'), 0);
  assert.equal(compareVersions('1.9.9', '2.0.0'), -1);
});

test('prefers Windows NSIS Setup exe over portable exe', () => {
  const assets = [
    { name: 'Haidou-2.1.0-arm64.dmg', browser_download_url: 'https://example.com/mac.dmg' },
    { name: 'Haidou-2.1.0-x64-Portable.exe', browser_download_url: 'https://example.com/portable.exe' },
    { name: 'Haidou-2.1.0-x64-Setup.exe', browser_download_url: 'https://example.com/setup.exe' },
  ];
  assert.equal(pickWindowsAsset(assets)?.name, 'Haidou-2.1.0-x64-Setup.exe');
  assert.equal(
    pickWindowsAsset(assets.slice(0, 2))?.name,
    'Haidou-2.1.0-x64-Portable.exe',
  );
  assert.equal(pickWindowsAsset([assets[0]]), null);
});
