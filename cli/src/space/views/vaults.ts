import { describeItem, maskItem, oneTimeCode, type DriveEntry, type DriveVault, type VaultItem } from '@mailora/sdk/vaults';
import { newPassword } from '../../commands/account.js';
import { baseName, download, localStat, localTree, upload } from '../../files.js';
import { sizeText } from '../../io.js';
import { fieldValue, passVaults, type Located } from '../../items.js';
import { DEVELOPERS_URL, NotConnected, type Context } from '../context.js';
import { copy } from '../system.js';
import type { Choice, Keys } from '../ui.js';
import { vaultKeyView } from './signIn.js';

async function put(context: Context, text: string, secret: boolean): Promise<void> {
  const { ui, io } = context;
  const { clears } = await copy(io.env, text, secret, (sequence) => ui.tui.terminal.write(sequence));
  ui.print(`${ui.theme.good('✓')} ${ui.t(clears ? 'copiedSecret' : 'copied')}`);
}

/** Vaults of one app, or a word on why there is none. */
async function openApp(context: Context, app: 'pass' | 'drive') {
  const { ui } = context;
  if (!context.connected) {
    context.report(new NotConnected());
    return null;
  }
  if (!context.opensVaults && context.signedIn && !(await vaultKeyView(context))) return null;
  const vaults = context.opensVaults ? await context.attempt(ui.t('opening'), context.vaults()) : undefined;
  if (vaults === null) return null;
  if (!vaults?.list().some((vault) => vault.app === app)) {
    ui.print(ui.t(app === 'pass' ? 'noVault' : 'noDrive', { url: DEVELOPERS_URL }));
    return null;
  }
  return vaults;
}

/** Items of every Pass vault that match, by name. */
export async function findItems(context: Context, text: string): Promise<Located[]> {
  const vaults = await context.vaults();
  if (!vaults.list().some((vault) => vault.app === 'pass')) return [];
  const found: Located[] = [];
  for (const vault of passVaults(vaults)) for (const item of await (text ? vault.search(text) : vault.list())) found.push({ vault, item });
  return found.sort((a, b) => a.item.name.localeCompare(b.item.name));
}

export const itemChoice = ({ vault, item }: Located): Choice<Located> => ({ value: { vault, item }, label: item.name, description: `${describeItem(item)} · ${vault.name}` });

const has = (item: VaultItem, field: string) => Boolean((item.fields as unknown as Record<string, unknown>)[field]);
const copyKeys = (context: Context, item: VaultItem | undefined): Keys => (item
  ? {
      ...(has(item, 'username') ? { u: context.ui.t('keyCopyUser') } : {}),
      ...(has(item, 'password') ? { p: context.ui.t('keyCopyPassword') } : {}),
      ...(oneTimeCode(item) ? { c: context.ui.t('keyCopyCode') } : {}),
    }
  : {});

async function copyField(context: Context, item: VaultItem, key: string): Promise<boolean> {
  const field = ({ u: 'username', p: 'password', c: 'otp' } as Record<string, string>)[key];
  if (!field || (field === 'otp' ? !oneTimeCode(item) : !has(item, field))) return false;
  await put(context, fieldValue(item, field), field !== 'username');
  return true;
}

export async function passView(context: Context, search = ''): Promise<void> {
  const { ui } = context;
  const { t } = ui;
  if (!(await openApp(context, 'pass'))) return;
  let text = search;
  let at = 0;
  for (;;) {
    const items = await context.attempt(t('loading'), () => findItems(context, text));
    if (!items) return;
    // The letters act on the selected item: they are the ones of a login, the most common type.
    const keys: Keys = { ...(items.length > 0 ? { u: t('keyCopyUser'), p: t('keyCopyPassword'), c: t('keyCopyCode') } : {}), s: t('keySearch') };
    const picked = await ui.choose(text ? t('results', { text }) : t('passwords'), items.map(itemChoice), { keys, at });
    if (!picked) return;
    at = picked.index;
    if (picked.key === 's') {
      const typed = await ui.ask(t('askSearch'), { value: text });
      if (typed !== null) [text, at] = [typed, 0];
    } else if (picked.key === 'enter' || !(await copyField(context, picked.value.item, picked.key))) await openItem(context, picked.value);
  }
}

export async function openItem(context: Context, { vault, item }: Located): Promise<void> {
  const { ui } = context;
  let reveal = false;
  for (;;) {
    const shown = reveal ? item : maskItem(item);
    const rows = [...Object.entries(shown.fields), ...shown.custom.map((field): [string, unknown] => [field.label, field.value])]
      .filter(([name, value]) => name !== 'passwordUpdatedAt' && value !== '' && value !== null && !(Array.isArray(value) && value.length === 0));
    const text = [`${ui.theme.dim(vault.name)}`, ...rows.map(([name, value]) => `${ui.theme.dim(`${ui.plain(name)}:`)} ${ui.plain(Array.isArray(value) ? value.join(', ') : String(value))}`), ...(shown.notes ? ['', ui.plain(shown.notes)] : [])].join('\n');
    const key = await ui.read(item.name, text, { ...copyKeys(context, item), ...(reveal ? {} : { v: ui.t('keyReveal') }) });
    if (key === null) return;
    if (key === 'v') reveal = true;
    else await copyField(context, item, key);
  }
}

export async function passwordView(context: Context): Promise<void> {
  const password = newPassword();
  await copy(context.io.env, password, false, (sequence) => context.ui.tui.terminal.write(sequence));
  context.ui.print(context.ui.t('newPassword', { password: context.ui.theme.bold(password) }));
}

export async function driveView(context: Context): Promise<void> {
  const { ui } = context;
  const vaults = await openApp(context, 'drive');
  if (!vaults) return;
  const spaces = vaults.list().filter((vault) => vault.app === 'drive');
  if (spaces.length === 1) return void (await browse(context, vaults.drive(spaces[0]!.id)));
  for (;;) {
    const picked = await ui.choose('Drive', spaces.map((space) => ({ value: space.id, label: space.name })));
    if (!picked) return;
    await browse(context, vaults.drive(picked.value));
  }
}

async function browse(context: Context, drive: DriveVault): Promise<void> {
  const { ui } = context;
  const { t } = ui;
  const trail: { path: string; at: number }[] = [{ path: '/', at: 0 }];
  while (trail.length > 0) {
    const here = trail.at(-1)!;
    const entries = await context.attempt(t('loading'), () => drive.entriesIn(here.path));
    if (!entries) return;
    const sorted = [...entries].sort((a, b) => Number(b.type === 'folder') - Number(a.type === 'folder') || a.name.localeCompare(b.name));
    const choices = sorted.map((entry): Choice<DriveEntry> => ({ value: entry, label: entry.type === 'folder' ? `${entry.name}/` : entry.name, description: `${entry.type === 'folder' ? '' : `${sizeText(entry.size)} · `}${context.date(entry.updatedAt, { dateStyle: 'medium' })}` }));
    const picked = await ui.choose(`${drive.name} ${here.path}`, choices, { keys: { ...(entries.length > 0 ? { g: t('keyDownload'), d: t('keyTrash') } : {}), u: t('keyUpload'), n: t('keyNewFolder') }, at: here.at });
    if (!picked) {
      trail.pop();
      continue;
    }
    here.at = picked.index;
    const { key, value } = picked;
    if (key === 'u') await send(context, drive, here.path);
    else if (key === 'n') {
      const name = await ui.ask(t('askFolderName'));
      if (name) await context.attempt(t('loading'), drive.mkdir(`${here.path.replace(/\/$/, '')}/${name}`));
    } else if (key === 'd') {
      if ((await ui.confirm(`${t('keyTrash')} : ${value.name} ?`)) && (await context.attempt(t('loading'), async () => { await drive.trash(value.id); return true; }))) ui.print(`${ui.theme.good('✓')} ${t('trashed')} ${ui.theme.dim(ui.plain(value.name))}`);
    } else if (key === 'enter' && value.type === 'folder') trail.push({ path: value.path, at: 0 });
    else await save(context, drive, value);
  }
}

async function save(context: Context, drive: DriveVault, entry: DriveEntry): Promise<void> {
  const { ui } = context;
  const saved = await context.attempt(`${ui.t('loading')} ${ui.plain(entry.name)}`, download(drive, entry, './', false));
  if (saved) ui.print(saved.map(({ file, size }) => `${ui.theme.good('✓')} ${ui.t('savedFile', { file: ui.plain(file) })} ${ui.theme.dim(sizeText(size))}`).join('\n') || ui.t('empty'));
}

async function send(context: Context, drive: DriveVault, folder: string): Promise<void> {
  const { ui, io } = context;
  const typed = await ui.ask(ui.t('askLocalFile'));
  if (!typed) return;
  // A path dropped on the terminal comes quoted, and `~` is only known to the shell.
  const path = typed.replace(/^(['"])(.*)\1$/, '$2').replace(/^~(?=[/\\])/, io.env.HOME ?? '~');
  if (!(await localStat(path))) return ui.failure(ui.t('notFoundLocal', { file: path }));
  const sent = await context.attempt(ui.t('sending'), async () => {
    const { entries } = await localTree(path, `${folder.replace(/\/$/, '')}/${baseName(path)}`);
    for (const entry of entries) await (entry.folder ? drive.mkdir(entry.target) : upload(drive, entry.file, entry.target));
    return entries.length;
  });
  if (sent !== null) ui.print(`${ui.theme.good('✓')} ${ui.t('uploaded', { file: ui.plain(baseName(path)) })}`);
}
