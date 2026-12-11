import assert from 'node:assert/strict';
import test from 'node:test';
import { Editor, type JSONContent } from '@tiptap/core';
import { FontSize, TextStyle } from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import FontFamily from '@tiptap/extension-font-family';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Table } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import {
  createReplaceAllTransaction,
  insertTabIndentation,
  NotesEditorBehaviorExtension,
  NotesStarterKit,
  reverseTabIndentation,
} from '../../src/features/notes/extensions/NotesEditorBehavior';
import { NoteImageNode } from '../../src/features/notes/extensions/NoteImageNode';

interface TestMark {
  type: string;
  attrs?: Record<string, unknown>;
}

interface TestNode {
  type: string;
  attrs?: Record<string, unknown>;
  text?: string;
  marks?: TestMark[];
  content?: TestNode[];
}

function getJsonDoc(editor: Editor): TestNode {
  return editor.getJSON() as unknown as TestNode;
}

function createHeadlessNotesEditor(content: JSONContent): Editor {
  return new Editor({
    element: null,
    extensions: [
      NotesStarterKit.configure({
        bulletList: { keepMarks: true },
        orderedList: { keepMarks: true },
        link: false,
        underline: {},
      }),
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TaskList,
      TaskItem.extend({ content: '(paragraph | heading) block*' }).configure({ nested: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      NoteImageNode.configure({ inline: false, allowBase64: true }),
      NotesEditorBehaviorExtension,
    ],
    content,
  });
}

function triggerShortcut(
  editor: Editor,
  shortcut: 'Tab' | 'Shift-Tab' | 'Backspace'
): boolean {
  const shortcuts = NotesEditorBehaviorExtension.config.addKeyboardShortcuts?.call({
    name: NotesEditorBehaviorExtension.name,
    options: NotesEditorBehaviorExtension.options,
    storage: NotesEditorBehaviorExtension.storage,
    editor,
    type: undefined,
    parent: undefined,
  } as never);
  const handler = shortcuts?.[shortcut];
  if (!handler) return false;
  return handler({ editor } as never);
}

test('insertTabIndentation inserts tab mid-line preserving active marks and indents block at start', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'HelloWorld', marks: [{ type: 'bold' }] }],
      },
    ],
  });

  // Mid-line cursor between "Hello" and "World" -> inserts '\t'
  editor.commands.setTextSelection(6);
  assert.equal(insertTabIndentation(editor.state, editor.view.dispatch), true);
  assert.equal(editor.getText(), 'Hello\tWorld');

  const p = getJsonDoc(editor).content?.[0];
  assert.equal(p?.type, 'paragraph');
  assert.ok(p?.content?.every((n) => n.marks?.some((m) => m.type === 'bold')));

  // Shift+Tab mid-line right after '\t' removes it
  assert.equal(reverseTabIndentation(editor.state, editor.view.dispatch), true);
  assert.equal(editor.getText(), 'HelloWorld');

  // At start of line (pos 1) -> increases persistent block indent
  editor.commands.setTextSelection(1);
  assert.equal(insertTabIndentation(editor.state, editor.view.dispatch), true);
  assert.equal(getJsonDoc(editor).content?.[0]?.attrs?.indent, 1);
  assert.equal(editor.getText(), 'HelloWorld');
  editor.destroy();
});

test('Tab on empty line then typing then bullet keeps bullet marker and text aligned at indent', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Normal heading line' }] },
      { type: 'paragraph' },
    ],
  });

  // Cursor on empty 2nd paragraph
  const p1Size = editor.state.doc.child(0).nodeSize;
  editor.commands.setTextSelection(p1Size + 1);

  // Press Tab twice to indent line to level 2
  assert.equal(triggerShortcut(editor, 'Tab'), true);
  assert.equal(triggerShortcut(editor, 'Tab'), true);
  assert.equal(getJsonDoc(editor).content?.[1]?.attrs?.indent, 2);

  // Type text into the indented line
  editor.view.dispatch(editor.state.tr.insertText('Indented bullet item'));
  assert.equal(getJsonDoc(editor).content?.[1]?.attrs?.indent, 2);

  // Convert ONLY this indented paragraph into a bullet list
  assert.equal(editor.commands.toggleBulletList(), true);

  const doc = getJsonDoc(editor);
  assert.equal(doc.content?.length, 2);
  assert.equal(doc.content?.[0]?.type, 'paragraph');
  assert.equal(doc.content?.[1]?.type, 'bulletList');

  const listItem = doc.content?.[1]?.content?.[0];
  assert.equal(listItem?.attrs?.indent, 2);
  assert.equal(listItem?.content?.[0]?.attrs?.indent ?? 0, 0);
  // No stray leading '\t' separating the bullet marker from the first word!
  assert.equal(listItem?.content?.[0]?.content?.[0]?.text, 'Indented bullet item');

  // renderHTML spec emits data-indent and margin-left on <li> (NOT on inner <p>)
  const pmListItem = editor.state.doc.child(1).child(0);
  const pmInnerPara = pmListItem.child(0);
  const liDomSpec = editor.schema.nodes.listItem.spec.toDOM?.(pmListItem) as unknown as [
    string,
    Record<string, string>,
    number
  ];
  const pDomSpec = editor.schema.nodes.paragraph.spec.toDOM?.(pmInnerPara) as unknown as [
    string,
    Record<string, string>,
    number
  ];
  assert.equal(liDomSpec?.[0], 'li');
  assert.equal(liDomSpec?.[1]?.['data-indent'], '2');
  assert.equal(liDomSpec?.[1]?.style, 'margin-left: 4rem');
  assert.equal(pDomSpec?.[1]?.['data-indent'], undefined);
  editor.destroy();
});

test('converting legacy tab-prefixed paragraph into bullet normalizes tabs onto listItem indent', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: '\t\tLegacy text' }] },
    ],
  });

  editor.commands.setTextSelection(5);
  assert.equal(editor.commands.toggleBulletList(), true);

  const doc = getJsonDoc(editor);
  const li = doc.content?.[0]?.content?.[0];
  assert.equal(li?.attrs?.indent, 2);
  assert.equal(li?.content?.[0]?.attrs?.indent ?? 0, 0);
  assert.equal(li?.content?.[0]?.content?.[0]?.text, 'Legacy text');
  editor.destroy();
});

test('switching between normal text, bullet list, ordered list, and back preserves indentation', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { indent: 2 },
        content: [{ type: 'text', text: 'Consistent item' }],
      },
    ],
  });

  editor.commands.setTextSelection(4);

  // Normal (indent 2) -> Bullet List
  assert.equal(editor.commands.toggleBulletList(), true);
  let doc = getJsonDoc(editor);
  assert.equal(doc.content?.[0]?.type, 'bulletList');
  assert.equal(doc.content?.[0]?.content?.[0]?.attrs?.indent, 2);

  // Bullet List -> Ordered List
  assert.equal(editor.commands.toggleOrderedList(), true);
  doc = getJsonDoc(editor);
  assert.equal(doc.content?.[0]?.type, 'orderedList');
  assert.equal(doc.content?.[0]?.content?.[0]?.attrs?.indent, 2);

  // Ordered List -> Bullet List
  assert.equal(editor.commands.toggleBulletList(), true);
  doc = getJsonDoc(editor);
  assert.equal(doc.content?.[0]?.type, 'bulletList');
  assert.equal(doc.content?.[0]?.content?.[0]?.attrs?.indent, 2);

  // Bullet List OFF -> Normal Paragraph with indent 2 intact
  assert.equal(editor.commands.toggleBulletList(), true);
  doc = getJsonDoc(editor);
  assert.equal(doc.content?.[0]?.type, 'paragraph');
  assert.equal(doc.content?.[0]?.attrs?.indent, 2);
  assert.equal(doc.content?.[0]?.content?.[0]?.text, 'Consistent item');
  editor.destroy();
});

test('multi-paragraph Tab and Shift-Tab adjust block indent and exclude untouched trailing block', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'First' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Second' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Third' }] },
    ],
  });

  editor.commands.setTextSelection({ from: 2, to: 16 });
  assert.equal(insertTabIndentation(editor.state, editor.view.dispatch), true);

  let docJson = getJsonDoc(editor);
  assert.equal(docJson.content?.[0]?.attrs?.indent, 1);
  assert.equal(docJson.content?.[1]?.attrs?.indent, 1);
  assert.equal(docJson.content?.[2]?.attrs?.indent ?? 0, 0);

  // Reverse via Shift+Tab
  assert.equal(reverseTabIndentation(editor.state, editor.view.dispatch), true);
  docJson = getJsonDoc(editor);
  assert.equal(docJson.content?.[0]?.attrs?.indent ?? 0, 0);
  assert.equal(docJson.content?.[1]?.attrs?.indent ?? 0, 0);
  editor.destroy();
});

test('Tab after a list indents paragraph instead of merging into previous list', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'List item' }] }],
          },
        ],
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'After list' }],
      },
    ],
  });

  const listNodeSize = editor.state.doc.child(0).nodeSize;
  editor.commands.setTextSelection(listNodeSize + 1);
  assert.equal(triggerShortcut(editor, 'Tab'), true);

  const doc = getJsonDoc(editor);
  assert.equal(doc.content?.length, 2);
  assert.equal(doc.content?.[0]?.type, 'bulletList');
  assert.equal(doc.content?.[1]?.type, 'paragraph');
  assert.equal(doc.content?.[1]?.attrs?.indent, 1);
  assert.equal(doc.content?.[1]?.content?.[0]?.text, 'After list');

  // Shift-Tab removes the indent while keeping focus inside the editor
  assert.equal(triggerShortcut(editor, 'Shift-Tab'), true);
  assert.equal(getJsonDoc(editor).content?.[1]?.attrs?.indent ?? 0, 0);
  editor.destroy();
});

test('Tab and Shift-Tab move bullet+text on first item and nest/un-nest child items preserving parent indent', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            attrs: { indent: 1 },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Parent' }] }],
          },
          {
            type: 'listItem',
            attrs: { indent: 1 },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Child' }] }],
          },
        ],
      },
    ],
  });

  // Tab on 1st item increases its indent (moving bullet + text together)
  editor.commands.setTextSelection(4);
  assert.equal(triggerShortcut(editor, 'Tab'), true);
  assert.equal(getJsonDoc(editor).content?.[0]?.content?.[0]?.attrs?.indent, 2);

  // Shift-Tab on 1st item decreases its indent back to 1
  assert.equal(triggerShortcut(editor, 'Shift-Tab'), true);
  assert.equal(getJsonDoc(editor).content?.[0]?.content?.[0]?.attrs?.indent, 1);

  // Put cursor in 2nd list item ("Child") -> Tab nests it inside Parent cleanly
  const firstItemSize = editor.state.doc.child(0).child(0).nodeSize;
  editor.commands.setTextSelection(1 + firstItemSize + 2);
  assert.equal(triggerShortcut(editor, 'Tab'), true);

  const afterSink = getJsonDoc(editor);
  assert.equal(afterSink.content?.[0]?.content?.length, 1);
  const nestedList = afterSink.content?.[0]?.content?.[0]?.content?.[1];
  assert.equal(nestedList?.type, 'bulletList');
  assert.equal(nestedList?.content?.[0]?.attrs?.indent ?? 0, 0);

  // Shift-Tab lifts nested child back out to sibling aligned with Parent (indent: 1)
  assert.equal(triggerShortcut(editor, 'Shift-Tab'), true);
  const afterLift = getJsonDoc(editor);
  assert.equal(afterLift.content?.[0]?.content?.length, 2);
  assert.equal(afterLift.content?.[0]?.content?.[1]?.attrs?.indent, 1);
  editor.destroy();
});

test('saved JSON round-trip preserves indented paragraphs and indented lists', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { indent: 2 },
        content: [{ type: 'text', text: 'Saved paragraph' }],
      },
      {
        type: 'orderedList',
        content: [
          {
            type: 'listItem',
            attrs: { indent: 1 },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Saved step' }] }],
          },
        ],
      },
    ],
  });

  const savedJson = editor.getJSON();
  const reopened = createHeadlessNotesEditor(savedJson);
  const reopenedJson = getJsonDoc(reopened);

  assert.equal(reopenedJson.content?.[0]?.attrs?.indent, 2);
  assert.equal(reopenedJson.content?.[1]?.content?.[0]?.attrs?.indent, 1);

  const reopenedParaSpec = reopened.schema.nodes.paragraph.spec.toDOM?.(
    reopened.state.doc.child(0)
  ) as unknown as [string, Record<string, string>, number];
  const reopenedLiSpec = reopened.schema.nodes.listItem.spec.toDOM?.(
    reopened.state.doc.child(1).child(0)
  ) as unknown as [string, Record<string, string>, number];
  assert.equal(reopenedParaSpec?.[1]?.['data-indent'], '2');
  assert.equal(reopenedParaSpec?.[1]?.style, 'margin-left: 4rem');
  assert.equal(reopenedLiSpec?.[1]?.['data-indent'], '1');
  assert.equal(reopenedLiSpec?.[1]?.style, 'margin-left: 2rem');
  editor.destroy();
  reopened.destroy();
});

test('Tab navigates between table cells', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      {
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A1' }] }] },
              { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'B1' }] }] },
            ],
          },
        ],
      },
    ],
  });

  editor.commands.setTextSelection(4);
  assert.equal(editor.isActive('table'), true);
  assert.equal(triggerShortcut(editor, 'Tab'), true);
  assert.equal(editor.state.selection.$from.parent.textContent, 'B1');

  assert.equal(triggerShortcut(editor, 'Shift-Tab'), true);
  assert.equal(editor.state.selection.$from.parent.textContent, 'A1');
  editor.destroy();
});

test('toggleBulletList converts only the current paragraph and keeps other blocks untouched', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Intro paragraph' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Target item' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Outro paragraph' }] },
    ],
  });

  const p1Size = editor.state.doc.child(0).nodeSize;
  editor.commands.setTextSelection(p1Size + 3);
  assert.equal(editor.commands.toggleBulletList(), true);

  const doc = getJsonDoc(editor);
  assert.equal(doc.content?.length, 3);
  assert.equal(doc.content?.[0]?.type, 'paragraph');
  assert.equal(doc.content?.[1]?.type, 'bulletList');
  assert.equal(doc.content?.[1]?.content?.[0]?.content?.[0]?.content?.[0]?.text, 'Target item');
  assert.equal(doc.content?.[2]?.type, 'paragraph');

  assert.equal(editor.commands.toggleBulletList(), true);
  const restored = getJsonDoc(editor);
  assert.equal(restored.content?.length, 3);
  assert.equal(restored.content?.[1]?.type, 'paragraph');
  assert.equal(restored.content?.[1]?.content?.[0]?.text, 'Target item');
  editor.destroy();
});

test('toggleBulletList on single paragraph with hardBreak lines converts ONLY the line at cursor', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { textAlign: 'center' },
        content: [
          { type: 'text', text: 'Line 1' },
          { type: 'hardBreak' },
          {
            type: 'text',
            text: 'Line 2',
            marks: [{ type: 'bold' }, { type: 'textStyle', attrs: { color: '#dc2626' } }],
          },
          { type: 'hardBreak' },
          { type: 'text', text: 'Line 3' },
        ],
      },
    ],
  });

  editor.commands.setTextSelection(10);
  assert.equal(editor.commands.toggleBulletList(), true);

  const doc = getJsonDoc(editor);
  assert.equal(doc.content?.length, 3);
  assert.equal(doc.content?.[0]?.type, 'paragraph');
  assert.equal(doc.content?.[0]?.content?.[0]?.text, 'Line 1');

  assert.equal(doc.content?.[1]?.type, 'bulletList');
  const itemPara = doc.content?.[1]?.content?.[0]?.content?.[0];
  assert.equal(itemPara?.type, 'paragraph');
  assert.equal(itemPara?.attrs?.textAlign, 'center');
  assert.equal(itemPara?.content?.[0]?.text, 'Line 2');
  assert.ok(itemPara?.content?.[0]?.marks?.some((m) => m.type === 'bold'));
  assert.ok(
    itemPara?.content?.[0]?.marks?.some(
      (m) => m.type === 'textStyle' && m.attrs?.color === '#dc2626'
    )
  );

  assert.equal(doc.content?.[2]?.type, 'paragraph');
  assert.equal(doc.content?.[2]?.content?.[0]?.text, 'Line 3');

  assert.equal(editor.commands.toggleBulletList(), true);
  const afterToggleOff = getJsonDoc(editor);
  assert.equal(afterToggleOff.content?.length, 3);
  assert.equal(afterToggleOff.content?.[1]?.type, 'paragraph');
  assert.equal(afterToggleOff.content?.[1]?.attrs?.textAlign, 'center');
  assert.ok(afterToggleOff.content?.[1]?.content?.[0]?.marks?.some((m) => m.type === 'bold'));
  editor.destroy();
});

test('toggleOrderedList converts only selected hardBreak lines and preserves heading alignment', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Keep plain' },
          { type: 'hardBreak' },
          { type: 'text', text: 'Step one' },
          { type: 'hardBreak' },
          { type: 'text', text: 'Step two' },
        ],
      },
      {
        type: 'heading',
        attrs: { level: 2, textAlign: 'right' },
        content: [{ type: 'text', text: 'Heading target' }],
      },
    ],
  });

  editor.commands.setTextSelection({ from: 14, to: 27 });
  assert.equal(editor.chain().toggleOrderedList().run(), true);

  const doc = getJsonDoc(editor);
  assert.equal(doc.content?.length, 3);
  assert.equal(doc.content?.[0]?.type, 'paragraph');
  assert.equal(doc.content?.[1]?.type, 'orderedList');
  assert.equal(doc.content?.[1]?.content?.length, 2);
  assert.equal(doc.content?.[2]?.type, 'heading');

  const headingStart = editor.state.doc.child(0).nodeSize + editor.state.doc.child(1).nodeSize;
  editor.commands.setTextSelection(headingStart + 3);
  assert.equal(editor.chain().toggleBulletList().run(), true);

  const doc2 = getJsonDoc(editor);
  assert.equal(doc2.content?.length, 3);
  assert.equal(doc2.content?.[1]?.type, 'orderedList');
  assert.equal(doc2.content?.[2]?.type, 'bulletList');
  assert.equal(doc2.content?.[2]?.content?.[0]?.content?.[0]?.type, 'heading');
  assert.equal(doc2.content?.[2]?.content?.[0]?.content?.[0]?.attrs?.level, 2);
  assert.equal(doc2.content?.[2]?.content?.[0]?.content?.[0]?.attrs?.textAlign, 'right');
  assert.equal(doc2.content?.[2]?.content?.[0]?.content?.[0]?.content?.[0]?.text, 'Heading target');
  editor.destroy();
});

test('allows multiple independent bullet and ordered lists in different parts of the document', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'First list item' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Middle separator' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Second list item' }] },
    ],
  });

  editor.commands.setTextSelection(3);
  assert.equal(editor.commands.toggleBulletList(), true);

  const sepEnd = editor.state.doc.child(0).nodeSize + editor.state.doc.child(1).nodeSize;
  editor.commands.setTextSelection(sepEnd + 3);
  assert.equal(editor.commands.toggleOrderedList(), true);

  const doc = getJsonDoc(editor);
  assert.equal(doc.content?.length, 3);
  assert.equal(doc.content?.[0]?.type, 'bulletList');
  assert.equal(doc.content?.[1]?.type, 'paragraph');
  assert.equal(doc.content?.[2]?.type, 'orderedList');

  assert.equal(editor.commands.toggleBulletList(), true);
  const switched = getJsonDoc(editor);
  assert.equal(switched.content?.length, 3);
  assert.equal(switched.content?.[0]?.type, 'bulletList');
  assert.equal(switched.content?.[1]?.type, 'paragraph');
  assert.equal(switched.content?.[2]?.type, 'bulletList');
  editor.destroy();
});

test('createReplaceAllTransaction replaces text while preserving tab indentations and marks', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: '\talpha beta', marks: [{ type: 'italic' }] },
        ],
      },
    ],
  });

  const result = createReplaceAllTransaction(editor.state, 'beta', 'gamma');
  assert.ok(result);
  assert.equal(result.count, 1);
  editor.view.dispatch(result.tr);

  const p = getJsonDoc(editor).content?.[0];
  assert.equal(p?.content?.[0]?.text, '\talpha gamma');
  assert.ok(p?.content?.[0]?.marks?.some((m) => m.type === 'italic'));
  editor.destroy();
});

test('headings retain their heading level and size across bullet, ordered, and toggle-off transitions', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1, indent: 1 },
        content: [{ type: 'text', text: 'Large Heading' }],
      },
    ],
  });

  editor.commands.setTextSelection(4);

  // Heading -> Bullet list keeps H1 + indent
  assert.equal(editor.commands.toggleBulletList(), true);
  let doc = getJsonDoc(editor);
  assert.equal(doc.content?.[0]?.type, 'bulletList');
  assert.equal(doc.content?.[0]?.content?.[0]?.attrs?.indent, 1);
  assert.equal(doc.content?.[0]?.content?.[0]?.content?.[0]?.type, 'heading');
  assert.equal(doc.content?.[0]?.content?.[0]?.content?.[0]?.attrs?.level, 1);

  // Bullet list -> Ordered list keeps H1 + indent
  assert.equal(editor.commands.toggleOrderedList(), true);
  doc = getJsonDoc(editor);
  assert.equal(doc.content?.[0]?.type, 'orderedList');
  assert.equal(doc.content?.[0]?.content?.[0]?.attrs?.indent, 1);
  assert.equal(doc.content?.[0]?.content?.[0]?.content?.[0]?.type, 'heading');
  assert.equal(doc.content?.[0]?.content?.[0]?.content?.[0]?.attrs?.level, 1);

  // Toggle OFF -> restores H1 + indent
  assert.equal(editor.commands.toggleOrderedList(), true);
  doc = getJsonDoc(editor);
  assert.equal(doc.content?.[0]?.type, 'heading');
  assert.equal(doc.content?.[0]?.attrs?.level, 1);
  assert.equal(doc.content?.[0]?.attrs?.indent, 1);
  editor.destroy();
});

test('active FontSize mark is preserved when enabling bullet or ordered lists on empty and populated lines', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [{ type: 'paragraph' }],
  });

  // 1. Pick FontSize 22px on an empty line, enable bullet list, then type
  editor.commands.setTextSelection(1);
  editor.commands.setFontSize('22px');
  assert.equal(editor.commands.toggleBulletList(), true);
  editor.view.dispatch(editor.state.tr.insertText('Sized bullet'));

  let doc = getJsonDoc(editor);
  let textNode = doc.content?.[0]?.content?.[0]?.content?.[0]?.content?.[0];
  assert.equal(textNode?.text, 'Sized bullet');
  assert.ok(
    textNode?.marks?.some((m) => m.type === 'textStyle' && m.attrs?.fontSize === '22px')
  );

  // 2. Switch to ordered list and toggle off -> fontSize 22px stays intact
  assert.equal(editor.commands.toggleOrderedList(), true);
  assert.equal(editor.commands.toggleOrderedList(), true);
  doc = getJsonDoc(editor);
  textNode = doc.content?.[0]?.content?.[0];
  assert.equal(textNode?.text, 'Sized bullet');
  assert.ok(
    textNode?.marks?.some((m) => m.type === 'textStyle' && m.attrs?.fontSize === '22px')
  );
  editor.destroy();
});

test('inserted NoteImageNode can be selected and deleted cleanly without removing surrounding paragraphs', () => {
  const editor = createHeadlessNotesEditor({
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Before image' }] },
      { type: 'image', attrs: { src: 'data:image/png;base64,iVBORw0KGgo=', alt: 'sample.png' } },
      { type: 'paragraph', content: [{ type: 'text', text: 'After image' }] },
    ],
  });

  const imgPos = editor.state.doc.child(0).nodeSize;
  editor.commands.setNodeSelection(imgPos);
  assert.equal(editor.isActive('image'), true);
  assert.equal(editor.commands.deleteSelection(), true);

  const doc = getJsonDoc(editor);
  assert.equal(doc.content?.length, 2);
  assert.equal(doc.content?.[0]?.content?.[0]?.text, 'Before image');
  assert.equal(doc.content?.[1]?.content?.[0]?.text, 'After image');
  editor.destroy();
});


