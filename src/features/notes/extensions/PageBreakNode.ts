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
          'my-6 border-t-2 border-dashed border-slate-300 dark:border-slate-700 amethyst:border-amethyst-soft/60 tiramisu:border-tiramisu-gold aurora:border-aurora-jade pt-1 text-center text-[11px] font-mono text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:border-blush-rose blush:text-blush-muted linen:border-linen-taupe linen:text-linen-slate lavender:border-lavender-iris lavender:text-lavender-muted velvet:border-velvet-copper velvet:text-velvet-mustard botanical:border-botanical-sage botanical:text-botanical-muted select-none',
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
