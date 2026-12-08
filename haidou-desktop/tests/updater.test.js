'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  AppUpdater,
  compareVersions,
  parseVersion,
  pickWindowsAsset,
  resolveMirrorUrl,
  parseMirrorManifest,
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

test('resolves domestic Aliyun mirror URLs and parses latest.json manifest', () => {
  assert.equal(
    resolveMirrorUrl('http://47.101.35.248/', 'downloads/Haidou-2.3.1-x64-Setup.exe'),
    'http://47.101.35.248/downloads/Haidou-2.3.1-x64-Setup.exe',
  );
  assert.equal(
    resolveMirrorUrl('http://47.101.35.248', 'https://cdn.example.com/pkg.exe'),
    'https://cdn.example.com/pkg.exe',
  );

  const parsed = parseMirrorManifest(
    {
      version: '2.3.1',
      setupName: 'Haidou-2.3.1-x64-Setup.exe',
      setupUrl: 'downloads/Haidou-2.3.1-x64-Setup.exe',
      setupSize: 92000000,
      portableName: 'Haidou-2.3.1-x64-Portable.exe',
      portableUrl: 'downloads/Haidou-2.3.1-x64-Portable.exe',
      releaseNotes: '修复悬浮窗与国内直连更新',
    },
    { baseUrl: 'http://47.101.35.248', platform: 'win32' },
  );
  assert.equal(parsed.latestVersion, '2.3.1');
  assert.equal(parsed.downloadUrl, 'http://47.101.35.248/downloads/Haidou-2.3.1-x64-Setup.exe');
  assert.equal(parsed.fileName, 'Haidou-2.3.1-x64-Setup.exe');
  assert.equal(parsed.releaseUrl, 'http://47.101.35.248/#download');
});

test('AppUpdater prioritizes domestic mirror first and falls back to GitHub when mirror fails', async () => {
  const calls = [];
  const mirrorUpdater = new AppUpdater({
    currentVersion: '2.3.0',
    platform: 'win32',
    getMirrorUrl: () => 'http://47.101.35.248',
    getRepo: () => 'chengfeixue/haidou-aram',
    fetchImpl: async (url) => {
      calls.push(url);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          version: '2.3.1',
          setupName: 'Haidou-2.3.1-x64-Setup.exe',
          setupUrl: 'downloads/Haidou-2.3.1-x64-Setup.exe',
          setupSize: 91000000,
        }),
      };
    },
  });

  const st1 = await mirrorUpdater.checkForUpdates();
  assert.equal(calls.length, 1);
  assert.equal(calls[0], 'http://47.101.35.248/downloads/latest.json');
  assert.equal(st1.source, 'mirror');
  assert.equal(st1.hasUpdate, true);
  assert.equal(st1.downloadUrl, 'http://47.101.35.248/downloads/Haidou-2.3.1-x64-Setup.exe');
  assert.equal(
    st1.fallbackDownloadUrl,
    'https://github.com/chengfeixue/haidou-aram/releases/download/v2.3.1/Haidou-2.3.1-x64-Setup.exe',
  );

  // Simulate mirror failure -> must seamlessly fall back to GitHub Releases API
  const fallbackCalls = [];
  const fallbackUpdater = new AppUpdater({
    currentVersion: '2.3.0',
    platform: 'win32',
    getMirrorUrl: () => 'http://47.101.35.248',
    getRepo: () => 'chengfeixue/haidou-aram',
    fetchImpl: async (url) => {
      fallbackCalls.push(url);
      if (url.includes('47.101.35.248')) {
        throw new Error('ECONNREFUSED');
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          tag_name: 'v2.3.1',
          html_url: 'https://github.com/chengfeixue/haidou-aram/releases/tag/v2.3.1',
          assets: [
            {
              name: 'Haidou-2.3.1-x64-Setup.exe',
              size: 91000000,
              browser_download_url:
                'https://github.com/chengfeixue/haidou-aram/releases/download/v2.3.1/Haidou-2.3.1-x64-Setup.exe',
            },
          ],
        }),
      };
    },
  });

  const st2 = await fallbackUpdater.checkForUpdates();
  assert.equal(fallbackCalls.length, 2);
  assert.equal(st2.source, 'github');
  assert.equal(st2.hasUpdate, true);
  assert.match(st2.downloadUrl, /github\.com/);
});
