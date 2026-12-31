import { CombinedAutocompleteProvider, matchesKey, ProcessTerminal, TuiMainScreen, type Terminal } from '@earendil-works/pi-tui';
import type { Io } from '../io.js';
import { compareVersions, readState } from '../update/versions.js';
import { VERSION } from '../version.js';
import { Exit, SLASH, summary } from './commands.js';
import { Context } from './context.js';
import { findLanguage, translator } from './language.js';
import { asCommand, LOCAL, NOT_HERE, runCommand } from './shell.js';
import { logo, makeTheme } from './theme.js';
import { Ui } from './ui.js';
import { searchView } from './views/search.js';
import { signInView } from './views/signIn.js';

const LEAVE_WITHIN_MS = 2_000;
const HISTORY_LINES = 400;

/** Opens the space and answers when the person leaves it. */
export async function runSpace(io: Io, terminal: Terminal = new ProcessTerminal(), { signIn = false }: { signIn?: boolean } = {}): Promise<number> {
  const language = await findLanguage(io);
  const tui = new TuiMainScreen(terminal);
  const ui = new Ui(tui, makeTheme(io.env), translator(language));
  const context = new Context(io, ui, language);
  const suggest = () => ui.suggestWith(new CombinedAutocompleteProvider(SLASH.map(({ name, text }) => ({ name, description: ui.t(text) })), process.cwd()));
  suggest();

  return new Promise((resolve) => {
    let leaving = 0;
    let working = false;
    const leave = async () => {
      await context.close();
      tui.stop();
      resolve(0);
    };

    const step = async (work: () => Promise<void>) => {
      working = true;
      ui.prompt.disableSubmit = true;
      try {
        await work();
      } catch (error) {
        if (error instanceof Exit) return void (await leave());
        context.report(error);
      } finally {
        working = false;
        ui.prompt.disableSubmit = false;
      }
      suggest();
      ui.home();
    };

    ui.prompt.onSubmit = (typed) => {
      const text = typed.trim();
      if (!text || working) return;
      ui.prompt.addToHistory(text);
      ui.print(`${ui.theme.coral('›')} ${ui.theme.dim(ui.plain(text))}`);
      void step(() => handle(context, text));
    };

    tui.addInputListener((data) => {
      if (matchesKey(data, 'ctrl+d') && !ui.inPanel && !ui.prompt.getText()) {
        void leave();
        return { consume: true };
      }
      if (!matchesKey(data, 'ctrl+c')) return undefined;
      if (Date.now() - leaving < LEAVE_WITHIN_MS) void leave();
      else if (ui.inPanel) ui.cancel();
      else if (ui.prompt.getText()) ui.prompt.setText('');
      else {
        leaving = Date.now();
        ui.print(ui.theme.dim(ui.t('pressAgain')));
      }
      return { consume: true };
    });

    tui.start();
    const [first, ...others] = logo(ui.theme);
    const beside = [`${ui.theme.bold('Mailora')} ${ui.theme.dim(VERSION)}`, ui.t('tagline'), ui.theme.dim(ui.t('start'))];
    ui.print([first, ...others.map((line, index) => `${line}   ${beside[index] ?? ''}`)].join('\n'));
    void step(async () => {
      announceUpdate(ui, io.env);
      const connected = await context.reconnect();
      if (!connected) ui.print(ui.t('welcome'));
      if (signIn || !connected) await signInView(context);
      await summary(context);
    });
  });
}

function announceUpdate(ui: Ui, env: NodeJS.ProcessEnv): void {
  const { latest, active, last } = readState(env);
  if (active === VERSION && last?.ok && Date.now() - Date.parse(last.at) < 60_000) ui.print(`${ui.theme.good('✓')} ${ui.t('updated', { version: VERSION })}`);
  else if (latest && compareVersions(latest, VERSION) > 0) ui.print(ui.theme.dim(ui.t('updateReady', { version: latest })));
}

/** `/name text`, a command of the terminal, or a search. */
async function handle(context: Context, text: string): Promise<void> {
  const { ui, io } = context;
  /** Signs in first where nothing would work otherwise. */
  const online = async () => context.connected || (await signInView(context));
  if (/^(exit|quit)$/i.test(text)) throw new Exit();
  if (text.startsWith('/')) {
    const [, name, rest] = /^\/(\S*)\s*([\s\S]*)$/.exec(text)!;
    const slash = SLASH.find((known) => known.name === (name === 'quit' ? 'exit' : name));
    if (!slash) return ui.failure(ui.t('unknown', { name: `/${name}` }));
    if (slash.online && !(await online())) return;
    return slash.run(context, slash.search ? rest!.trim() : '');
  }
  const words = asCommand(text);
  if (!words) return void ((await online()) && (await searchView(context, text)));
  const [name] = words as [string];
  // One word that is also a view: the view says more than the help of the command.
  const view = words.length === 1 ? SLASH.find((known) => known.name === name) : undefined;
  if (view && (!view.online || (await online()))) return view.run(context, '');
  if (view) return;
  if (NOT_HERE.includes(name)) return ui.failure(ui.t('notHere', { name }));
  if (!LOCAL.includes(name) && !(await online())) return;
  let output = '';
  const flush = () => {
    const lines = ui.plain(output).replace(/\n+$/, '').split('\n');
    output = '';
    if (lines.some(Boolean)) ui.print(lines.slice(-HISTORY_LINES).join('\n'));
  };
  // `listen` never ends by itself: its lines appear as they come.
  const live = name === 'listen';
  await ui.busy(live ? `${ui.t('listening')} (esc)` : ui.t('loading'), (signal) => runCommand(io, words, signal, (chunk) => {
    output += chunk;
    if (live) flush();
  }));
  flush();
  if (name === 'logout') await context.reconnect();
}
