import type { TiptapJSONNode } from '../types';

export function countWordsInTiptapNode(node: TiptapJSONNode | undefined | null): number {
  if (!node) return 0;
  let text = '';
  const walk = (n: TiptapJSONNode) => {
    if (n.text) {
      text += ' ' + n.text;
    }
    if (Array.isArray(n.content)) {
      for (const child of n.content) {
        walk(child);
      }
    }
  };
  walk(node);
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

function renderMarks(text: string, marks?: Array<{ type: string; attrs?: Record<string, unknown> }>): string {
  if (!marks || marks.length === 0) return text;
  let out = text;
  for (const mark of marks) {
    if (mark.type === 'bold') out = `**${out}**`;
    else if (mark.type === 'italic') out = `*${out}*`;
    else if (mark.type === 'strike') out = `~~${out}~~`;
    else if (mark.type === 'code') out = `\`${out}\``;
    else if (mark.type === 'link' && mark.attrs?.href) {
      out = `[${out}](${String(mark.attrs.href)})`;
    }
  }
  return out;
}

function renderInline(nodes?: TiptapJSONNode[]): string {
  if (!nodes) return '';
  return nodes
    .map((n) => {
      if (n.type === 'text') {
        return renderMarks(n.text || '', n.marks);
      }
      if (n.type === 'hardBreak') return '  \n';
      return renderInline(n.content);
    })
    .join('');
}

export function tiptapJsonToMarkdown(doc: TiptapJSONNode): string {
  if (!doc.content) return '';
  const blocks: string[] = [];

  for (const node of doc.content) {
    switch (node.type) {
      case 'heading': {
        const level = Number(node.attrs?.level || 1);
        const prefix = '#'.repeat(Math.min(6, Math.max(1, level)));
        blocks.push(`${prefix} ${renderInline(node.content)}`);
        break;
      }
      case 'paragraph': {
        blocks.push(renderInline(node.content));
        break;
      }
      case 'bulletList':
      case 'orderedList':
      case 'taskList': {
        const formatList = (listNode: TiptapJSONNode, depth: number): string[] => {
          const out: string[] = [];
          (listNode.content || []).forEach((li, idx) => {
            const itemIndent = Math.max(0, Math.min(8, Math.round(Number(li.attrs?.indent || 0))));
            const pad = '  '.repeat(depth + itemIndent);
            const marker =
              listNode.type === 'orderedList'
                ? `${idx + 1}. `
                : listNode.type === 'taskList'
                ? `- [${li.attrs?.checked ? 'x' : ' '}] `
                : '- ';
            let emittedMain = false;
            for (const child of li.content || []) {
              if (
                child.type === 'bulletList' ||
                child.type === 'orderedList' ||
                child.type === 'taskList'
              ) {
                out.push(...formatList(child, depth + itemIndent + 1));
              } else {
                const lineText = renderInline(child.content || (child.text ? [child] : []));
                out.push(`${pad}${emittedMain ? '  ' : marker}${lineText}`);
                emittedMain = true;
              }
            }
            if (!emittedMain) {
              out.push(`${pad}${marker}`);
            }
          });
          return out;
        };
        blocks.push(formatList(node, 0).join('\n'));
        break;
      }
      case 'blockquote': {
        const inner = (node.content || []).map((c) => `> ${renderInline(c.content)}`).join('\n');
        blocks.push(inner);
        break;
      }
      case 'codeBlock': {
        const code = (node.content || []).map((c) => c.text || '').join('');
        blocks.push(`\`\`\`\n${code}\n\`\`\``);
        break;
      }
      case 'horizontalRule': {
        blocks.push('---');
        break;
      }
      case 'pageBreak': {
        blocks.push('\n<!-- pagebreak -->\n');
        break;
      }
      case 'table': {
        const rows = node.content || [];
        const lines: string[] = [];
        rows.forEach((row, rIdx) => {
          const cells = (row.content || []).map((cell) =>
            renderInline(cell.content?.[0]?.content || cell.content).replace(/\|/g, '\\|')
          );
          lines.push(`| ${cells.join(' | ')} |`);
          if (rIdx === 0) {
            lines.push(`| ${cells.map(() => '---').join(' | ')} |`);
          }
        });
        blocks.push(lines.join('\n'));
        break;
      }
      case 'image': {
        const alt = String(node.attrs?.alt || 'image');
        const src = String(node.attrs?.src || '');
        blocks.push(`![${alt}](${src})`);
        break;
      }
      case 'embeddedDrawing': {
        const drawingId = String(node.attrs?.drawingId || 'drawing');
        blocks.push(`<!-- embedded-drawing:${drawingId} -->\n[Embedded Diagram: ${drawingId}]`);
        break;
      }
      default:
        if (node.content) {
          blocks.push(renderInline(node.content));
        }
        break;
    }
  }

  return blocks.join('\n\n').trim();
}
