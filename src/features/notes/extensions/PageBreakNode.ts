import { Node, mergeAttributes } from '@tiptap/core';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    pageBreak: {
      insertPageBreak: () => ReturnType;
    };
  }
}

export const PageBreakNode = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: 'div[data-page-break="true"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-page-break': 'true',
        class:
          'my-6 border-t-2 border-dashed border-slate-300 dark:border-slate-700 aesthetic:border-copper/60 blush:border-blush-rose linen:border-linen-taupe pt-1 text-center text-[11px] font-mono text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate select-none',
      }),
      'Page Break',
    ];
  },

  addCommands() {
    return {
      insertPageBreak:
        () =>
        ({ commands }) => {
          return commands.insertContent({ type: this.name });
        },
    };
  },
});
