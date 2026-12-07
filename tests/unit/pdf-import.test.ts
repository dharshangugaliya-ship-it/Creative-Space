import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildNoteTiptapNodesFromPdf,
  computeWhiteboardPdfLayout,
  deriveTitleFromImportedFileName,
  deriveTitleFromPdfFileName,
  groupPdfTextItemsIntoParagraphs,
  parsePdfPageSelection,
} from '../../src/shared/utils/pdf-import';

test('deriveTitleFromPdfFileName strips extension and handles blank names', () => {
  assert.equal(deriveTitleFromPdfFileName('Q4 Architecture Spec.PDF'), 'Q4 Architecture Spec');
  assert.equal(deriveTitleFromPdfFileName('my.report.v2.pdf'), 'my.report.v2');
  assert.equal(deriveTitleFromPdfFileName('Lecture_01 - Intro.pdf'), 'Lecture_01 - Intro');
  assert.equal(deriveTitleFromPdfFileName('.pdf'), 'Imported PDF');
});

test('deriveTitleFromImportedFileName preserves imported note filenames across formats', () => {
  assert.equal(deriveTitleFromImportedFileName('Study Guide.md'), 'Study Guide');
  assert.equal(deriveTitleFromImportedFileName('chapter.1.markdown'), 'chapter.1');
  assert.equal(deriveTitleFromImportedFileName('meeting-notes.txt'), 'meeting-notes');
  assert.equal(deriveTitleFromImportedFileName('Project Brief.html'), 'Project Brief');
  assert.equal(deriveTitleFromImportedFileName('Handout.PDF'), 'Handout');
  assert.equal(deriveTitleFromImportedFileName('   '), 'Imported Note');
});

test('parsePdfPageSelection parses all, ranges, and rejects invalid specs', () => {
  assert.deepEqual(parsePdfPageSelection('all', 4), [1, 2, 3, 4]);
  assert.deepEqual(parsePdfPageSelection('', 3), [1, 2, 3]);
  assert.deepEqual(parsePdfPageSelection('3, 1-2, 2, 5-6', 6), [1, 2, 3, 5, 6]);

  assert.throws(() => parsePdfPageSelection('0-2', 5), /Invalid page range/);
  assert.throws(() => parsePdfPageSelection('4-2', 5), /Invalid page range/);
  assert.throws(() => parsePdfPageSelection('7', 5), /out of range/);
  assert.throws(() => parsePdfPageSelection('abc', 5), /Invalid page selection/);
});

test('computeWhiteboardPdfLayout arranges pages without overlap in grid, row, and column modes', () => {
  const pages = [
    { pageNumber: 1, width: 600, height: 800 },
    { pageNumber: 2, width: 600, height: 800 },
    { pageNumber: 3, width: 600, height: 800 },
    { pageNumber: 4, width: 800, height: 600 },
  ];

  const grid = computeWhiteboardPdfLayout(pages, { x: 100, y: 50 }, 'grid', 300, 40);
  assert.equal(grid.length, 4);
  assert.deepEqual(grid[0], { pageNumber: 1, x: 100, y: 50, width: 300, height: 400 });
  assert.deepEqual(grid[1], { pageNumber: 2, x: 440, y: 50, width: 300, height: 400 });
  assert.deepEqual(grid[2], { pageNumber: 3, x: 780, y: 50, width: 300, height: 400 });
  assert.deepEqual(grid[3], { pageNumber: 4, x: 100, y: 490, width: 300, height: 225 });

  const row = computeWhiteboardPdfLayout(pages.slice(0, 2), { x: 0, y: 0 }, 'row', 300, 30);
  assert.equal(row[0].x, 0);
  assert.equal(row[1].x, 330);
  assert.equal(row[1].y, 0);

  const col = computeWhiteboardPdfLayout(pages.slice(0, 2), { x: 0, y: 0 }, 'column', 300, 30);
  assert.equal(col[0].y, 0);
  assert.equal(col[1].x, 0);
  assert.equal(col[1].y, 430);
});

test('groupPdfTextItemsIntoParagraphs reconstructs lines and splits paragraphs by vertical gap or bullets', () => {
  const paragraphs = groupPdfTextItemsIntoParagraphs([
    { str: 'world.', x: 60, y: 700, height: 12 },
    { str: 'Hello', x: 20, y: 700, height: 12 },
    { str: 'Second line of first paragraph.', x: 20, y: 685, height: 12 },
    { str: 'New paragraph after large gap.', x: 20, y: 650, height: 12 },
    { str: '• Bullet item one', x: 20, y: 634, height: 12 },
  ]);

  assert.deepEqual(paragraphs, [
    'Hello world. Second line of first paragraph.',
    'New paragraph after large gap.',
    '• Bullet item one',
  ]);
});

test('buildNoteTiptapNodesFromPdf generates Tiptap text, image, and pageBreak nodes', () => {
  const nodes = buildNoteTiptapNodesFromPdf(
    [
      {
        pageNumber: 1,
        paragraphs: ['Intro paragraph.'],
        imageUrl: '/api/assets/p1.png',
      },
      {
        pageNumber: 2,
        paragraphs: [],
        imageUrl: '/api/assets/p2.png',
      },
    ],
    {
      fileName: 'Design-Deck.pdf',
      mode: 'both',
      insertPageBreaks: true,
      includePageHeadings: true,
    }
  );

  assert.equal(nodes[0].type, 'heading');
  assert.equal(nodes[1].type, 'image');
  assert.equal(nodes[2].type, 'paragraph');
  assert.equal(nodes[3].type, 'pageBreak');
  assert.equal(nodes[4].type, 'heading');
  assert.equal(nodes[5].type, 'image');

  const scannedTextOnly = buildNoteTiptapNodesFromPdf(
    [{ pageNumber: 1, paragraphs: [] }],
    {
      fileName: 'Scan.pdf',
      mode: 'text',
      insertPageBreaks: false,
      includePageHeadings: false,
    }
  );
  assert.equal(scannedTextOnly.length, 1);
  assert.equal(scannedTextOnly[0].type, 'paragraph');
  assert.ok(scannedTextOnly[0].content?.[0].text?.includes('no extractable text'));
});
