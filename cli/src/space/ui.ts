import {
  Container, decodePrintableKey, Editor, Input, Loader, matchesKey, SelectList, Spacer, Text, TruncatedText, truncateToWidth, wrapTextWithAnsi,
  type AutocompleteProvider, type Component, type SelectItem, type SelectListTheme, type TUI,
} from '@earendil-works/pi-tui';
import { printable, printableText } from '../io.js';
import type { Translate } from './language.js';
import type { Theme } from './theme.js';

export interface Choice<T> {
  value: T;
  label: string;
  description?: string;
}
/** Letter of an action, and its name in the language of the person. */
export type Keys = Record<string, string>;
export interface Picked<T> {
  value: T;
  index: number;
  /** `enter`, or the letter of an action. */
  key: string;
}

const MAX_ROWS = 14;
const GAP_KEYS = '  ';
/** Letter typed, also when the terminal sends it in a longer form. */
const letterOf = (data: string) => decodePrintableKey(data) ?? data;

/** Text taller than the screen, moved with the arrows. */
class Reader implements Component {
  private top = 0;
  private lines: string[] = [];
  private rows = 0;
  constructor(private readonly text: string, private readonly height: () => number) {}
  invalidate(): void { this.lines = []; }
  get scrolls(): boolean { return this.lines.length > this.rows; }
  move(by: number): void { this.top = Math.max(0, Math.min(this.top + by, this.lines.length - this.rows)); }
  get page(): number { return Math.max(1, this.rows - 2); }
  render(width: number): string[] {
    this.lines = this.text.split('\n').flatMap((line) => wrapTextWithAnsi(line, Math.max(20, width - 2)));
    this.rows = Math.max(5, this.height());
    this.move(0);
    return this.lines.slice(this.top, this.top + this.rows).map((line) => ` ${line}`);
  }
}

/** The prompt at the bottom, the transcript above it, and the panels that take the place of the prompt. */
export class Ui {
  readonly prompt: Editor;
  private readonly transcript = new Container();
  private readonly slot = new Container();
  private cancelPanel: (() => void) | null = null;

  constructor(readonly tui: TUI, readonly theme: Theme, public t: Translate) {
    this.prompt = new Editor(tui, { borderColor: theme.coral, selectList: this.listTheme() }, { paddingX: 1, autocompleteMaxVisible: 8 });
    tui.addChild(this.transcript);
    tui.addChild(this.slot);
    this.home();
  }

  private listTheme(): SelectListTheme {
    const { coral, bold, dim } = this.theme;
    return { selectedPrefix: coral, selectedText: (text) => coral(bold(text)), description: dim, scrollInfo: dim, noMatch: dim };
  }

  /** True while a panel is shown instead of the prompt. */
  get inPanel(): boolean { return this.cancelPanel !== null; }
  cancel(): void { this.cancelPanel?.(); }

  suggestWith(provider: AutocompleteProvider): void { this.prompt.setAutocompleteProvider(provider); }

  home(): void {
    this.cancelPanel = null;
    this.slot.clear();
    this.slot.addChild(this.prompt);
    this.tui.setFocus(this.prompt);
    this.tui.requestRender();
  }

  /** Adds lines to the transcript. Colours are ours: a text from outside goes through `plain` first. */
  print(text: string): void {
    this.transcript.addChild(new Text(text, 1, 0));
    this.transcript.addChild(new Spacer(1));
    this.tui.requestRender();
  }
  failure(text: string): void { this.print(this.theme.bad(printable(text))); }
  clear(): void {
    this.transcript.clear();
    this.tui.requestRender(true);
  }

  private panel<T>(build: (finish: (value: T | null) => void) => { parts: Component[]; focus: Component }): Promise<T | null> {
    return new Promise((resolve) => {
      let over = false;
      const finish = (value: T | null) => {
        if (over) return;
        over = true;
        this.home();
        resolve(value);
      };
      const { parts, focus } = build(finish);
      this.cancelPanel = () => finish(null);
      this.slot.clear();
      for (const part of parts) this.slot.addChild(part);
      this.tui.setFocus(focus);
      this.tui.requestRender();
    });
  }

  private hint(keys: [string, string][]): Component {
    const { bold, dim } = this.theme;
    return new Text(keys.map(([key, name]) => `${bold(key)} ${dim(name)}`).join(GAP_KEYS), 1, 0);
  }
  private title(text: string): Component { return new TruncatedText(this.theme.bold(printable(text)), 1, 0); }

  /** A list to move in. Null when the person goes back. */
  choose<T>(title: string, choices: Choice<T>[], options: { keys?: Keys; at?: number } = {}): Promise<Picked<T> | null> {
    const { keys = {}, at = 0 } = options;
    return this.panel<Picked<T>>((finish) => {
      const items: SelectItem[] = choices.map(({ label, description }, index) => ({ value: String(index), label: printable(label), ...(description ? { description: printable(description) } : {}) }));
      const list = new SelectList(items, Math.max(5, Math.min(MAX_ROWS, this.tui.terminal.rows - 8)), this.listTheme(), { minPrimaryColumnWidth: 24, maxPrimaryColumnWidth: Math.max(32, Math.floor(this.tui.terminal.columns * 0.6)) });
      list.setSelectedIndex(at);
      const picked = (key: string) => {
        const index = Number(list.getSelectedItem()?.value ?? 0);
        return { value: choices[index]?.value as T, index, key };
      };
      list.onSelect = () => finish(picked('enter'));
      list.onCancel = () => finish(null);
      const focus: Component = {
        render: (width) => list.render(width),
        invalidate: () => list.invalidate(),
        handleInput: (data) => {
          if (Object.hasOwn(keys, letterOf(data))) return finish(picked(letterOf(data)));
          list.handleInput(data);
          this.tui.requestRender();
        },
      };
      const parts = [this.title(title), choices.length > 0 ? focus : new Text(this.theme.dim(this.t('empty')), 1, 0), this.hint([...(choices.length > 0 ? [['↵', this.t('keyOpen')] as [string, string]] : []), ...Object.entries(keys), ['esc', this.t('keyBack')]])];
      return { parts, focus };
    });
  }

  /** A long text with its actions. Answers the letter typed. */
  read(title: string, text: string, keys: Keys = {}): Promise<string | null> {
    return this.panel<string>((finish) => {
      const reader = new Reader(text, () => this.tui.terminal.rows - 7);
      const focus: Component = {
        render: (width) => reader.render(width),
        invalidate: () => reader.invalidate(),
        handleInput: (data) => {
          if (Object.hasOwn(keys, letterOf(data))) return finish(letterOf(data));
          if (matchesKey(data, 'escape') || matchesKey(data, 'enter')) return finish(null);
          if (matchesKey(data, 'down')) reader.move(1);
          else if (matchesKey(data, 'up')) reader.move(-1);
          else if (matchesKey(data, 'pageDown') || data === ' ') reader.move(reader.page);
          else if (matchesKey(data, 'pageUp')) reader.move(-reader.page);
          this.tui.requestRender();
        },
      };
      return { parts: [this.title(title), new Spacer(1), focus, new Spacer(1), this.hint([['↑↓', this.t('keyScroll')], ...Object.entries(keys), ['esc', this.t('keyBack')]])], focus };
    });
  }

  /** One line of text. `secret` shows dots. */
  ask(question: string, options: { value?: string; secret?: boolean } = {}): Promise<string | null> {
    return this.panel<string>((finish) => {
      const input = new Input({ prompt: this.theme.coral('› ') });
      if (options.value) {
        input.setValue(options.value);
        input.handleInput('\u0005');
      }
      input.onSubmit = (value) => finish(value.trim());
      input.onEscape = () => finish(null);
      const shown: Component = options.secret
        ? { render: (width) => [truncateToWidth(`${this.theme.coral('› ')}${'•'.repeat(input.getValue().length)}`, width)], invalidate: () => undefined, handleInput: (data) => { input.handleInput(data); this.tui.requestRender(); } }
        : input;
      return { parts: [new Text(this.theme.bold(question), 1, 0), shown, this.hint([['↵', this.t('keyNext')], ['esc', this.t('keyCancel')]])], focus: shown };
    });
  }

  /** Several lines of text: Enter starts a new one, Ctrl+S ends. */
  write(question: string, value = ''): Promise<string | null> {
    return this.panel<string>((finish) => {
      const editor = new Editor(this.tui, { borderColor: this.theme.dim, selectList: this.listTheme() }, { paddingX: 1 });
      if (value) editor.setText(value);
      const type = editor.handleInput.bind(editor);
      editor.handleInput = (data) => {
        if (matchesKey(data, 'ctrl+s')) return finish(editor.getExpandedText());
        if (matchesKey(data, 'escape')) return finish(null);
        if (matchesKey(data, 'enter')) editor.insertTextAtCursor('\n');
        else type(data);
        this.tui.requestRender();
      };
      return { parts: [this.title(question), editor, this.hint([['ctrl+s', this.t('keyNext')], ['↵', this.t('keyNewLine')], ['esc', this.t('keyCancel')]])], focus: editor };
    });
  }

  async confirm(question: string): Promise<boolean> {
    return (await this.choose(question, [{ value: false, label: this.t('no') }, { value: true, label: this.t('yes') }]))?.value === true;
  }

  /** Waits for a request behind a moving sign. Esc stops waiting: null. */
  async busy<T>(message: string, work: Promise<T> | ((signal: AbortSignal) => Promise<T>)): Promise<T | null> {
    const loader = new Loader(this.tui, this.theme.coral, this.theme.dim, message);
    const stop = new AbortController();
    const waited = this.panel<{ result: T } | { error: unknown }>((finish) => {
      (typeof work === 'function' ? work(stop.signal) : work).then((result) => finish({ result }), (error: unknown) => finish({ error }));
      const focus: Component = { render: () => [], invalidate: () => undefined, handleInput: (data) => { if (matchesKey(data, 'escape')) finish(null); } };
      return { parts: [loader, focus], focus };
    });
    const outcome = await waited;
    loader.stop();
    stop.abort();
    if (!outcome) return null;
    if ('error' in outcome) throw outcome.error;
    return outcome.result;
  }

  /** Text from outside, safe to show. */
  plain(text: string): string { return printableText(text); }
}
