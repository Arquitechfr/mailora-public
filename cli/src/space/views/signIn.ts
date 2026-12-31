import { hostname } from 'node:os';
import { hyperlink } from '@earendil-works/pi-tui';
import { MailoraError } from '@mailora/sdk';
import type { OAuthTokens } from '@mailora/sdk/oauth';
import { opensVaults } from '../../credentials.js';
import { finishElsewhere, isRemote, saveAccount, saveKey, signInHere, startElsewhere } from '../../signIn.js';
import { DEVELOPERS_URL, type Context } from '../context.js';
import { copy } from '../system.js';

type Way = 'browser' | 'code' | 'key';

/** The address in full, so that it can be copied by hand, and clickable where the terminal knows how. */
const addressOf = ({ ui }: Context, url: string) => ui.theme.dim(hyperlink(url, url));

/** Words for the ends that are a choice of the person or of time, not a failure. */
function explained(context: Context, error: unknown): void {
  const { ui } = context;
  if (error instanceof MailoraError) {
    if (error.code === 'access_denied') return ui.print(ui.t('signInRefused'));
    if (error.code === 'sign_in_timeout') return ui.failure(ui.t('signInTimeout'));
    if (error.code === 'invalid_grant' || error.code === 'invalid_state' || error.code === 'invalid_request') return ui.failure(ui.t('codeRefused'));
  }
  context.report(error);
}

function withBrowser(context: Context): Promise<OAuthTokens | null> {
  const { ui, io } = context;
  const { t } = ui;
  return ui.busy(t('waitingBrowser'), (signal) => signInHere(io, { done: t('browserDone'), refused: t('browserRefused') }, (url) => {
    ui.print(`${t('openedPage')}\n${addressOf(context, url)}`);
    context.openPage(url);
  }, signal));
}

async function withCode(context: Context): Promise<OAuthTokens | null> {
  const { ui, io } = context;
  const { t } = ui;
  const pending = await ui.busy(t('loading'), startElsewhere(io));
  if (!pending) return null;
  await copy(io.env, pending.url, false, (sequence) => ui.tui.terminal.write(sequence));
  ui.print(`${t('openElsewhere')}\n${addressOf(context, pending.url)}`);
  const code = await ui.ask(t('askCode'), { secret: true });
  return code ? ui.busy(t('checking'), finishElsewhere(io, pending, code)) : null;
}

const envWarning = ({ ui, io }: Context) => (io.env.MAILORA_API_KEY ? `\n${ui.t('envKey')}` : '');

async function withKey(context: Context): Promise<boolean> {
  const { ui, io } = context;
  const { t } = ui;
  const typed = await ui.ask(t('askKey', { url: DEVELOPERS_URL }), { secret: true });
  if (!typed) return false;
  if (!typed.startsWith('mlr_')) {
    ui.failure(t('keyStart'));
    return false;
  }
  const kept = await context.attempt(t('checking'), saveKey(io, typed));
  if (!kept) return false;
  await context.reconnect();
  ui.print(`${ui.theme.good('✓')} ${kept.besideAccount ? t('vaultKeyAdded') : t('connected', { name: ui.plain(kept.name) })}${envWarning(context)}`);
  return true;
}

/** Signs in without leaving the space. True once connected. */
export async function signInView(context: Context): Promise<boolean> {
  const { ui, io } = context;
  const { t } = ui;
  const ways: { value: Way; label: string; description: string }[] = [
    { value: 'browser', label: t('viaBrowser'), description: t('viaBrowserInfo') },
    { value: 'code', label: t('viaCode'), description: t('viaCodeInfo') },
    { value: 'key', label: t('viaKey'), description: t('viaKeyInfo') },
  ];
  let at = isRemote(io) ? 1 : 0;
  for (;;) {
    const picked = await ui.choose(t('signInTitle'), ways, { at });
    if (!picked) return false;
    at = picked.index;
    if (picked.value === 'key') {
      if (await withKey(context)) return true;
      continue;
    }
    try {
      const tokens = await (picked.value === 'browser' ? withBrowser(context) : withCode(context));
      if (!tokens) continue;
      await saveAccount(io, tokens);
      await context.reconnect();
      ui.print(`${ui.theme.good('✓')} ${t('signedIn', { device: ui.plain(hostname()) })}${envWarning(context)}`);
      return true;
    } catch (error) {
      explained(context, error);
    }
  }
}

/** The key of Pass and Drive never goes through a sign-in: it is asked for here, once. */
export async function vaultKeyView(context: Context): Promise<boolean> {
  const { ui, io } = context;
  const { t } = ui;
  ui.print(t('whyVaultKey', { url: DEVELOPERS_URL }));
  const typed = await ui.ask(t('askVaultKey'), { secret: true });
  if (!typed) return false;
  if (!typed.startsWith('mlr_') || !opensVaults({ apiKey: typed })) {
    ui.failure(t(typed.startsWith('mlr_') ? 'keyNoVault' : 'keyStart'));
    return false;
  }
  if (!(await context.attempt(t('checking'), saveKey(io, typed)))) return false;
  await context.reconnect();
  ui.print(`${ui.theme.good('✓')} ${t('vaultKeyAdded')}`);
  return true;
}
