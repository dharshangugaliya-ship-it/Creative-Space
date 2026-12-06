import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_FONT_CSS,
  findWorkspaceFont,
  resolveFontCssFamily,
  WORKSPACE_FONTS,
} from '../../src/shared/constants/fonts';
import { buildWhiteboardSvg } from '../../src/shared/utils/export-svg';
import type { WhiteboardObject } from '../../src/shared/types';

test('WORKSPACE_FONTS provides expected multi-category typography options', () => {
  const names = WORKSPACE_FONTS.map((f) => f.primaryName);
  assert.ok(names.includes('DM Sans'));
  assert.ok(names.includes('Inter'));
  assert.ok(names.includes('Plus Jakarta Sans'));
  assert.ok(names.includes('Space Grotesk'));
  assert.ok(names.includes('Lora'));
  assert.ok(names.includes('Playfair Display'));
  assert.ok(names.includes('Caveat'));
  assert.ok(names.includes('JetBrains Mono'));
  assert.equal(WORKSPACE_FONTS.length >= 8, true);
});

test('resolveFontCssFamily resolves by id, primary name, CSS string, and falls back safely', () => {
  assert.equal(resolveFontCssFamily('playfair'), '"Playfair Display", Georgia, serif');
  assert.equal(resolveFontCssFamily('Caveat'), '"Caveat", cursive');
  assert.equal(
    resolveFontCssFamily('"Lora", Georgia, serif'),
    '"Lora", Georgia, serif'
  );
  assert.equal(resolveFontCssFamily(undefined), DEFAULT_FONT_CSS);
  assert.equal(resolveFontCssFamily('unknown-font; injection()'), DEFAULT_FONT_CSS);
  assert.equal(findWorkspaceFont('Inter')?.id, 'inter');
});

test('buildWhiteboardSvg preserves selected fontFamily on text and sticky objects', () => {
  const objects: WhiteboardObject[] = [
    {
      id: 'txt_font',
      type: 'text',
      x: 40,
      y: 40,
      width: 220,
      height: 44,
      rotation: 0,
      zIndex: 1,
      locked: false,
      text: 'Hello Font',
      style: {
        stroke: '#0f172a',
        fill: 'transparent',
        strokeWidth: 1,
        opacity: 1,
        fontSize: 22,
        fontFamily: '"Playfair Display", Georgia, serif',
      },
    },
    {
      id: 'stk_font',
      type: 'sticky',
      x: 300,
      y: 40,
      width: 160,
      height: 140,
      rotation: 0,
      zIndex: 2,
      locked: false,
      stickyColor: '#fef08a',
      text: 'Handwritten note',
      style: {
        stroke: '#eab308',
        fill: '#fef08a',
        strokeWidth: 1,
        opacity: 1,
        fontSize: 16,
        fontFamily: '"Caveat", cursive',
      },
    },
  ];

  const svg = buildWhiteboardSvg(objects);
  assert.ok(svg.includes('Playfair Display'));
  assert.ok(svg.includes('Caveat'));
});
