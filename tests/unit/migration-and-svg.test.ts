import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWhiteboardSvg } from '../../src/shared/utils/export-svg';
import { countWordsInTiptapNode, tiptapJsonToMarkdown } from '../../src/shared/utils/markdown';
import { migrateAndValidateWhiteboard } from '../../src/shared/utils/migration';
import type { TiptapJSONNode, WhiteboardObject } from '../../src/shared/types';

test('migrateAndValidateWhiteboard preserves unknown fields and rejects future versions', () => {
  const valid = migrateAndValidateWhiteboard({
    documentType: 'whiteboard',
    schemaVersion: 1,
    id: 'b1',
    name: 'Test Board',
    customPluginTag: 'keep-me',
    canvas: { background: '#ffffff', gridType: 'dots', gridVisible: true },
    viewport: { x: 0, y: 0, zoom: 1 },
    objects: [],
    assets: [],
    updatedAt: 1000,
  });

  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.document.extra?.customPluginTag, 'keep-me');
  }

  const future = migrateAndValidateWhiteboard({
    documentType: 'whiteboard',
    schemaVersion: 99,
    id: 'b2',
  });
  assert.equal(future.ok, false);
});

test('buildWhiteboardSvg generates valid SVG containing shapes, arrows, and escaped text', () => {
  const objects: WhiteboardObject[] = [
    {
      id: 'r1',
      type: 'rect',
      x: 10,
      y: 20,
      width: 120,
      height: 60,
      rotation: 0,
      zIndex: 1,
      locked: false,
      text: 'A & B <node>',
      style: { stroke: '#2563eb', fill: '#eff6ff', strokeWidth: 2, opacity: 1 },
    },
    {
      id: 'a1',
      type: 'arrow',
      x: 130,
      y: 50,
      width: 60,
      height: 1,
      rotation: 0,
      zIndex: 2,
      locked: false,
      points: [
        { x: 130, y: 50 },
        { x: 190, y: 50 },
      ],
      style: { stroke: '#0f172a', fill: 'transparent', strokeWidth: 2, opacity: 1 },
    },
  ];

  const svg = buildWhiteboardSvg(objects, { background: '#ffffff' });
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.includes('<rect'));
  assert.ok(svg.includes('<line'));
  assert.ok(svg.includes('<polygon'));
  assert.ok(svg.includes('A &amp; B &lt;node&gt;'));
  assert.ok(svg.endsWith('</svg>'));
});

test('countWordsInTiptapNode and tiptapJsonToMarkdown format headings, checklists, and embedded drawings', () => {
  const doc: TiptapJSONNode = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Project Plan' }] },
      {
        type: 'taskList',
        content: [
          {
            type: 'taskItem',
            attrs: { checked: true },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ship storage' }] }],
          },
        ],
      },
      { type: 'embeddedDrawing', attrs: { drawingId: 'draw_42' } },
    ],
  };

  assert.equal(countWordsInTiptapNode(doc), 4);
  const md = tiptapJsonToMarkdown(doc);
  assert.ok(md.includes('# Project Plan'));
  assert.ok(md.includes('- [x] Ship storage'));
  assert.ok(md.includes('embedded-drawing:draw_42'));
});
