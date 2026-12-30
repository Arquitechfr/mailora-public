import type { VirtualTerminal } from './virtualTerminal.js';

const CELL = { width: 8.4, height: 18 };
const PAD = 18;
const BAR = 34;
const COLORS = { background: '#171D2D', bar: '#252F49', text: '#F4F6FB', dim: '#94A0B8', green: '#5FCF8F', red: '#FF8A78', coral: '#F05A35' };
const escape = (text: string) => text.replace(/[&<>]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]!);
/** Half blocks drawn as shapes: a font would leave gaps between them. */
const BLOCKS: Record<string, [top: number, height: number]> = { '█': [0, 1], '▀': [0, 0.5], '▄': [0.5, 0.5] };

/** What the terminal shows, as an image that stays sharp and weighs little. */
export function capture(terminal: VirtualTerminal, title: string): string {
  const buffer = terminal.screen.buffer.active;
  const rows = terminal.text().split('\n').length;
  const [width, height] = [Math.round(terminal.columns * CELL.width + PAD * 2), rows * CELL.height + BAR + PAD * 2];
  const parts: string[] = [];
  for (let row = 0; row < rows; row += 1) {
    const line = buffer.getLine(buffer.viewportY + row);
    const y = BAR + PAD + row * CELL.height;
    let run = { text: '', style: '', from: 0 };
    const flush = () => {
      const text = run.text.trimEnd();
      if (text) parts.push(`<text x="${(PAD + run.from * CELL.width).toFixed(1)}" y="${y + 13}" textLength="${(text.length * CELL.width).toFixed(1)}" ${run.style}>${escape(text)}</text>`);
      run = { text: '', style: '', from: 0 };
    };
    for (let column = 0; column < terminal.columns; column += 1) {
      const cell = line?.getCell(column);
      const char = cell?.getChars() || ' ';
      const color = !cell ? COLORS.text : cell.isFgRGB() ? `#${cell.getFgColor().toString(16).padStart(6, '0').toUpperCase()}` : cell.isFgPalette() ? ({ 1: COLORS.red, 2: COLORS.green }[cell.getFgColor()] ?? COLORS.coral) : cell.isDim() ? COLORS.dim : COLORS.text;
      const block = BLOCKS[char];
      if (block || char === '─') {
        flush();
        const [top, tall] = block ?? [0.5, 0.06];
        parts.push(`<rect x="${(PAD + column * CELL.width).toFixed(1)}" y="${(y + top * CELL.height).toFixed(1)}" width="${CELL.width + 0.4}" height="${(tall * CELL.height).toFixed(1)}" fill="${color}"/>`);
        continue;
      }
      const style = `fill="${color}"${cell?.isBold() ? ' font-weight="700"' : ''}`;
      if (style !== run.style && char !== ' ') {
        flush();
        run = { text: '', style, from: column };
      }
      // Aligned columns stay aligned: a wide gap ends the text.
      if (char === ' ' && run.text.endsWith(' ')) flush();
      if (run.style) run.text += char;
    }
    flush();
  }
  // Neighbours of one colour become one shape: a rule is one line, not a hundred.
  const shapes = parts.reduce<string[]>((merged, part) => {
    const [before, now] = [merged.at(-1), part].map((text) => /^<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" (.*)\/>$/.exec(text ?? ''));
    if (before && now && before[2] === now[2] && before[4] === now[4] && Math.abs(Number(before[1]) + Number(before[3]) - 0.4 - Number(now[1])) < 0.2) merged[merged.length - 1] = `<rect x="${before[1]}" y="${before[2]}" width="${(Number(now[1]) - Number(before[1]) + Number(now[3])).toFixed(1)}" ${before[4]}/>`;
    else merged.push(part);
    return merged;
  }, []);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escape(title)}">
<rect width="${width}" height="${height}" rx="10" fill="${COLORS.background}"/>
<path d="M0 ${BAR}V10A10 10 0 0 1 10 0H${width - 10}A10 10 0 0 1 ${width} 10V${BAR}Z" fill="${COLORS.bar}"/>
<circle cx="20" cy="17" r="5.5" fill="${COLORS.coral}"/><circle cx="38" cy="17" r="5.5" fill="${COLORS.dim}"/><circle cx="56" cy="17" r="5.5" fill="${COLORS.dim}"/>
<text x="${width / 2}" y="21.5" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12.5" fill="${COLORS.dim}">${escape(title)}</text>
<g font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace" font-size="14" shape-rendering="crispEdges" xml:space="preserve">
${shapes.join('\n')}
</g>
</svg>
`;
}
