import React from 'react';
import { Image } from '@tiptap/extension-image';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Trash2 } from 'lucide-react';

const NoteImageView: React.FC<NodeViewProps> = ({ node, deleteNode, selected }) => {
  const src = String(node.attrs.src || '');
  const alt = node.attrs.alt ? String(node.attrs.alt) : '';
  const title = node.attrs.title ? String(node.attrs.title) : undefined;

  return (
    <NodeViewWrapper
      as="div"
      data-testid="note-image-block"
      className="group/noteimg relative my-3 w-fit max-w-full select-none"
    >
      <img
        src={src}
        alt={alt}
        title={title}
        draggable={false}
        className={`block max-w-full h-auto rounded-lg transition-shadow ${
          selected
            ? 'ring-2 ring-blue-600 shadow-md amethyst:ring-amethyst-bright tiramisu:ring-tiramisu-coffee aurora:ring-aurora-glow blush:ring-blush-accent linen:ring-linen-ink lavender:ring-lavender-royal velvet:ring-velvet-copper botanical:ring-botanical-forest'
            : ''
        }`}
      />
      <button
        type="button"
        data-testid="note-image-delete"
        aria-label="Delete image"
        title="Delete image (or press Delete / Backspace)"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          deleteNode();
        }}
        className={`absolute top-2 right-2 flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold bg-slate-900/85 text-white hover:bg-red-600 shadow-md backdrop-blur-xs transition-opacity cursor-pointer ${
          selected
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 group-hover/noteimg:opacity-100 focus:opacity-100'
        }`}
      >
        <Trash2 className="w-3.5 h-3.5" />
        <span>Delete</span>
      </button>
    </NodeViewWrapper>
  );
};

export const NoteImageNode = Image.extend({
  addNodeView() {
    return ReactNodeViewRenderer(NoteImageView);
  },
});
