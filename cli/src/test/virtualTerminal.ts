import type { Terminal as Screen } from '@xterm/headless';
import xterm from '@xterm/headless';
import type { Terminal } from '@earendil-works/pi-tui';

/** A terminal in memory: what a person would see, and the keys they type. */
export class VirtualTerminal implements Terminal {
  readonly screen: Screen;
  private onInput: (data: string) => void = () => undefined;
  readonly kittyProtocolActive = false;

  constructor(readonly columns = 96, readonly rows = 30) {
    this.screen = new xterm.Terminal({ cols: columns, rows, scrollback: 2000, allowProposedApi: true });
  }
  start(onInput: (data: string) => void): void { this.onInput = onInput; }
  stop(): void { this.onInput = () => undefined; }
  async drainInput(): Promise<void> {}
  write(data: string): void { this.screen.write(data); }
  moveBy(lines: number): void { if (lines) this.write(`\u001b[${Math.abs(lines)}${lines > 0 ? 'B' : 'A'}`); }
  hideCursor(): void {}
  showCursor(): void {}
  clearLine(): void { this.write('\u001b[K'); }
  clearFromCursor(): void { this.write('\u001b[J'); }
  clearScreen(): void { this.write('\u001b[2J\u001b[H'); }
  setTitle(): void {}
  setProgress(): void {}
  setProgramStatus(): void {}

  /** Types keys one by one, as a keyboard does. */
  async type(...keys: string[]): Promise<void> {
    for (const key of keys) {
      this.onInput(key);
      await this.settle(20);
    }
  }
  settle(ms = 60): Promise<void> {
    return new Promise((resolve) => setTimeout(() => this.screen.write('', () => resolve()), ms));
  }
  /** Text of the visible screen, or of the scrollback too. */
  text(all = false): string {
    const buffer = this.screen.buffer.active;
    return Array.from({ length: all ? buffer.length : this.rows }, (_, row) => buffer.getLine(all ? row : buffer.viewportY + row)?.translateToString(true) ?? '').join('\n').trimEnd();
  }
  /** Waits for a text to appear. */
  async shows(text: string): Promise<void> {
    for (let tries = 0; tries < 100; tries += 1) {
      if (this.text().includes(text)) return;
      await this.settle(20);
    }
    throw new Error(`“${text}” never appeared:\n${this.text()}`);
  }
}

export const KEYS = { enter: '\r', esc: '\u001b', up: '\u001b[A', down: '\u001b[B', ctrlC: '\u0003', ctrlS: '\u0013', ctrlD: '\u0004' };
