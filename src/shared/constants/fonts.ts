export interface WorkspaceFontOption {
  id: string;
  label: string;
  cssFamily: string;
  primaryName: string;
  category: 'sans' | 'serif' | 'mono' | 'handwriting';
}

export const WORKSPACE_FONTS: readonly WorkspaceFontOption[] = [
  {
    id: 'dm-sans',
    label: 'DM Sans',
    primaryName: 'DM Sans',
    cssFamily: '"DM Sans", system-ui, -apple-system, sans-serif',
    category: 'sans',
  },
  {
    id: 'inter',
    label: 'Inter',
    primaryName: 'Inter',
    cssFamily: '"Inter", system-ui, -apple-system, sans-serif',
    category: 'sans',
  },
  {
    id: 'plus-jakarta',
    label: 'Plus Jakarta Sans',
    primaryName: 'Plus Jakarta Sans',
    cssFamily: '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
    category: 'sans',
  },
  {
    id: 'space-grotesk',
    label: 'Space Grotesk',
    primaryName: 'Space Grotesk',
    cssFamily: '"Space Grotesk", system-ui, -apple-system, sans-serif',
    category: 'sans',
  },
  {
    id: 'lora',
    label: 'Lora (Serif)',
    primaryName: 'Lora',
    cssFamily: '"Lora", Georgia, serif',
    category: 'serif',
  },
  {
    id: 'playfair',
    label: 'Playfair Display',
    primaryName: 'Playfair Display',
    cssFamily: '"Playfair Display", Georgia, serif',
    category: 'serif',
  },
  {
    id: 'caveat',
    label: 'Caveat (Handwritten)',
    primaryName: 'Caveat',
    cssFamily: '"Caveat", cursive',
    category: 'handwriting',
  },
  {
    id: 'jetbrains-mono',
    label: 'JetBrains Mono',
    primaryName: 'JetBrains Mono',
    cssFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
    category: 'mono',
  },
] as const;

export const DEFAULT_FONT_CSS = WORKSPACE_FONTS[0].cssFamily;

export function findWorkspaceFont(fontFamily?: string): WorkspaceFontOption | undefined {
  if (!fontFamily) return undefined;
  const trimmed = fontFamily.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  return WORKSPACE_FONTS.find(
    (f) =>
      f.id === lower ||
      f.cssFamily.toLowerCase() === lower ||
      f.primaryName.toLowerCase() === lower ||
      lower.includes(f.primaryName.toLowerCase())
  );
}

export function resolveFontCssFamily(fontFamily?: string): string {
  return findWorkspaceFont(fontFamily)?.cssFamily ?? DEFAULT_FONT_CSS;
}
