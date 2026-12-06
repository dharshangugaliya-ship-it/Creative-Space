export interface ColorSwatchOption {
  label: string;
  hex: string;
}

export function isDarkHexColor(color?: string | null): boolean {
  if (!color) return false;
  const raw = color.trim().replace(/^#/, '');
  const hex =
    raw.length === 3
      ? raw
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.48;
}

export const WHITEBOARD_STROKE_SWATCHES: string[] = [
  '#0f172a',
  '#f8fafc',
  '#2563eb',
  '#0d9488',
  '#dc2626',
  '#d97706',
  '#924DBF',
  '#5B47A4',
  '#7C64C0',
  '#6E2A0B',
  '#762908',
  '#C27E35',
  '#165A54',
  '#355E3B',
  '#1F4330',
  '#7D4E52',
];

export const WHITEBOARD_FILL_SWATCHES: string[] = [
  'transparent',
  '#ffffff',
  '#eff6ff',
  '#f0fdfa',
  '#fef2f2',
  '#fef9c3',
  '#EBE8F9',
  '#D9CFF2',
  '#C3B1E9',
  '#FBEDC3',
  '#CCB363',
  '#D7EFE5',
  '#B7C5A9',
  '#F0E4E4',
  '#EFEBE0',
  '#E6F8EE',
];

export const WHITEBOARD_STICKY_SWATCHES: string[] = [
  '#fef08a',
  '#dcfce7',
  '#dbeafe',
  '#fce7f3',
  '#fed7aa',
  '#EBE8F9',
  '#D9CFF2',
  '#C3B1E9',
  '#FBEDC3',
  '#CCB363',
  '#D7EFE5',
  '#B7C5A9',
  '#F0E4E4',
  '#EFEBE0',
  '#E2B87F',
  '#91DA73',
];

export const WHITEBOARD_CANVAS_BG_SWATCHES: ColorSwatchOption[] = [
  { label: 'Pure White', hex: '#ffffff' },
  { label: 'Cool Mist', hex: '#f8fafc' },
  { label: 'Warm Cream', hex: '#FAF7F2' },
  { label: 'Soft Ivory', hex: '#fefce8' },
  { label: 'Petal Mist', hex: '#F9F4F4' },
  { label: 'Soft Blush', hex: '#F0E4E4' },
  { label: 'Warm Sand', hex: '#E3D6C6' },
  { label: 'Mascarpone', hex: '#EFEBE0' },
  { label: 'Golden Edge', hex: '#E2B87F' },
  { label: 'Lavender Whisper', hex: '#EBE8F9' },
  { label: 'Soft Lavender', hex: '#D9CFF2' },
  { label: 'Petal Lilac', hex: '#C3B1E9' },
  { label: 'Deep Lavender', hex: '#5B47A4' },
  { label: 'Egg Nog', hex: '#FBEDC3' },
  { label: 'Mustard Gold', hex: '#CCB363' },
  { label: 'Burnished Copper', hex: '#C27E35' },
  { label: 'Rich Garnet', hex: '#762908' },
  { label: 'Velvet Forest', hex: '#1E3226' },
  { label: 'Seafoam Green', hex: '#D7EFE5' },
  { label: 'Sage Green', hex: '#B7C5A9' },
  { label: 'Olive Moss', hex: '#8A8F5A' },
  { label: 'Forest Green', hex: '#355E3B' },
  { label: 'Deep Evergreen', hex: '#1F4330' },
  { label: 'Sky Wash', hex: '#E0F2FE' },
  { label: 'Midnight Slate', hex: '#0f172a' },
  { label: 'Midnight Violet', hex: '#0F0529' },
  { label: 'Northern Abyss', hex: '#021C25' },
  { label: 'Cocoa Roast', hex: '#3F1604' },
];

export const DIAGRAM_STROKE_SWATCHES: string[] = [
  '#0f172a',
  '#f8fafc',
  '#2563eb',
  '#0d9488',
  '#dc2626',
  '#924DBF',
  '#5B47A4',
  '#762908',
  '#C27E35',
  '#355E3B',
  '#1F4330',
  '#7D4E52',
];

export const DIAGRAM_FILL_SWATCHES: string[] = [
  'transparent',
  '#ffffff',
  '#eff6ff',
  '#f0fdfa',
  '#fef9c3',
  '#fef2f2',
  '#EBE8F9',
  '#D9CFF2',
  '#FBEDC3',
  '#D7EFE5',
  '#B7C5A9',
  '#F0E4E4',
  '#EFEBE0',
];

export const DIAGRAM_CANVAS_BG_SWATCHES: ColorSwatchOption[] = [
  { label: 'Pure White', hex: '#ffffff' },
  { label: 'Warm Cream', hex: '#FAF7F2' },
  { label: 'Lavender Whisper', hex: '#EBE8F9' },
  { label: 'Soft Lavender', hex: '#D9CFF2' },
  { label: 'Egg Nog', hex: '#FBEDC3' },
  { label: 'Seafoam Green', hex: '#D7EFE5' },
  { label: 'Sage Green', hex: '#B7C5A9' },
  { label: 'Petal Mist', hex: '#F9F4F4' },
  { label: 'Velvet Forest', hex: '#1E3226' },
  { label: 'Deep Evergreen', hex: '#1F4330' },
  { label: 'Midnight Slate', hex: '#0f172a' },
];

export const NOTE_PAGE_BG_SWATCHES: ColorSwatchOption[] = [
  { label: 'Theme Default', hex: 'auto' },
  { label: 'Pure White', hex: '#ffffff' },
  { label: 'Warm Cream', hex: '#FAF7F2' },
  { label: 'Mascarpone', hex: '#EFEBE0' },
  { label: 'Petal Mist', hex: '#F9F4F4' },
  { label: 'Soft Blush', hex: '#F0E4E4' },
  { label: 'Lavender Whisper', hex: '#EBE8F9' },
  { label: 'Soft Lavender', hex: '#D9CFF2' },
  { label: 'Petal Lilac', hex: '#C3B1E9' },
  { label: 'Egg Nog', hex: '#FBEDC3' },
  { label: 'Mustard', hex: '#CCB363' },
  { label: 'Seafoam Green', hex: '#D7EFE5' },
  { label: 'Sage Green', hex: '#B7C5A9' },
  { label: 'Velvet Forest', hex: '#1E3226' },
  { label: 'Deep Evergreen', hex: '#1F4330' },
  { label: 'Rich Garnet', hex: '#762908' },
  { label: 'Deep Lavender', hex: '#5B47A4' },
  { label: 'Midnight Violet', hex: '#0F0529' },
  { label: 'Midnight Slate', hex: '#0f172a' },
];

export const NOTE_TEXT_COLOR_SWATCHES: ColorSwatchOption[] = [
  { label: 'Obsidian Ink', hex: '#0f172a' },
  { label: 'Slate Gray', hex: '#475569' },
  { label: 'Deep Lavender', hex: '#5B47A4' },
  { label: 'Royal Lavender', hex: '#7C64C0' },
  { label: 'Deep Evergreen', hex: '#1F4330' },
  { label: 'Forest Green', hex: '#355E3B' },
  { label: 'Olive Green', hex: '#8A8F5A' },
  { label: 'Rich Garnet', hex: '#762908' },
  { label: 'Copper', hex: '#C27E35' },
  { label: 'Dusty Plum', hex: '#7D4E52' },
  { label: 'Cobalt Blue', hex: '#2563eb' },
  { label: 'Egg Nog Light', hex: '#FBEDC3' },
  { label: 'Pure White', hex: '#ffffff' },
];

export const NOTE_HIGHLIGHT_SWATCHES: ColorSwatchOption[] = [
  { label: 'Butter Yellow', hex: '#fef08a' },
  { label: 'Lavender Mist', hex: '#EBE8F9' },
  { label: 'Soft Lavender', hex: '#D9CFF2' },
  { label: 'Petal Lilac', hex: '#C3B1E9' },
  { label: 'Seafoam Green', hex: '#D7EFE5' },
  { label: 'Sage Green', hex: '#B7C5A9' },
  { label: 'Egg Nog', hex: '#FBEDC3' },
  { label: 'Mustard Gold', hex: '#CCB363' },
  { label: 'Soft Blush', hex: '#F0E4E4' },
  { label: 'Warm Peach', hex: '#fed7aa' },
];
