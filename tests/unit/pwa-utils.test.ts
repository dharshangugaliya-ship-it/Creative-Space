import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  canShowHeaderInstallButton,
  getThemeBarColor,
  isIOSUserAgent,
  isStandaloneDisplayMode,
} from '../../src/utils/pwa';

test('PWA iOS detection handles iPhone, iPad, iPadOS desktop UA, and non-iOS agents', () => {
  assert.equal(
    isIOSUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'),
    true,
  );
  assert.equal(
    isIOSUserAgent('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'),
    true,
  );
  assert.equal(
    isIOSUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5),
    true,
  );
  assert.equal(
    isIOSUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0),
    false,
  );
  assert.equal(
    isIOSUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0.0.0'),
    false,
  );
});

test('PWA standalone detection and header button visibility obey standalone suppression', () => {
  assert.equal(isStandaloneDisplayMode(true, false), true);
  assert.equal(isStandaloneDisplayMode(false, true), true);
  assert.equal(isStandaloneDisplayMode(false, false), false);

  assert.equal(
    canShowHeaderInstallButton({ isInstalled: true, isInstallable: true, isIOS: true }),
    false,
  );
  assert.equal(
    canShowHeaderInstallButton({ isInstalled: false, isInstallable: true, isIOS: false }),
    true,
  );
  assert.equal(
    canShowHeaderInstallButton({ isInstalled: false, isInstallable: false, isIOS: true }),
    true,
  );
  assert.equal(
    canShowHeaderInstallButton({ isInstalled: false, isInstallable: false, isIOS: false }),
    false,
  );
});

test('PWA theme bar color maps light, dark, system, amethyst, tiramisu, aurora, blush, linen, lavender, velvet, and botanical modes accurately', () => {
  assert.equal(getThemeBarColor('light', true), '#f8fafc');
  assert.equal(getThemeBarColor('dark', false), '#020617');
  assert.equal(getThemeBarColor('system', false), '#f8fafc');
  assert.equal(getThemeBarColor('system', true), '#020617');
  assert.equal(getThemeBarColor('amethyst', false), '#0F0529');
  assert.equal(getThemeBarColor('amethyst', true), '#0F0529');
  assert.equal(getThemeBarColor('tiramisu', false), '#FAF7F0');
  assert.equal(getThemeBarColor('tiramisu', true), '#FAF7F0');
  assert.equal(getThemeBarColor('aurora', false), '#021C25');
  assert.equal(getThemeBarColor('aurora', true), '#021C25');
  assert.equal(getThemeBarColor('blush', false), '#F9F4F4');
  assert.equal(getThemeBarColor('blush', true), '#F9F4F4');
  assert.equal(getThemeBarColor('linen', false), '#FAF7F2');
  assert.equal(getThemeBarColor('linen', true), '#FAF7F2');
  assert.equal(getThemeBarColor('lavender', false), '#EBE8F9');
  assert.equal(getThemeBarColor('lavender', true), '#EBE8F9');
  assert.equal(getThemeBarColor('velvet', false), '#1E3226');
  assert.equal(getThemeBarColor('velvet', true), '#1E3226');
  assert.equal(getThemeBarColor('botanical', false), '#D7EFE5');
  assert.equal(getThemeBarColor('botanical', true), '#D7EFE5');
});

test('PWA required icon assets exist in public directory and are non-empty', () => {
  const requiredAssets = [
    'public/icon.svg',
    'public/apple-touch-icon.png',
    'public/pwa-192x192.png',
    'public/pwa-512x512.png',
    'public/pwa-maskable-512x512.png',
  ];

  for (const relPath of requiredAssets) {
    const absPath = path.resolve(process.cwd(), relPath);
    assert.equal(fs.existsSync(absPath), true, `Expected ${relPath} to exist`);
    const stat = fs.statSync(absPath);
    assert.ok(stat.size > 500, `Expected ${relPath} to be a valid non-empty asset`);
  }
});
