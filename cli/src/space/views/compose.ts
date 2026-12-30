import { isoOrDay, readWhen } from '../../dates.js';
import type { Context } from '../context.js';

const split = (text: string) => text.split(/[,;]/).map((part) => part.trim()).filter(Boolean);

interface Outcome {
  status: string;
  sendAt?: string | null;
}

function announce({ ui, date }: { ui: Context['ui']; date: (iso: string) => string }, result: Outcome, to: string): void {
  if (result.status === 'draft') ui.print(ui.t('draftFirst'));
  else if (result.status === 'scheduled') ui.print(ui.t('scheduled', { date: date(result.sendAt ?? '') }));
  else ui.print(`${ui.theme.good('✓')} ${ui.t('sent', { to: ui.plain(to) })}`);
}
const say = (context: Context, result: Outcome, to: string) => announce({ ui: context.ui, date: (iso) => context.date(iso) }, result, to);

/** Asks for each part of a message, then what to do with it. Esc at any step gives up. */
export async function compose(context: Context, start: { to?: string; subject?: string } = {}): Promise<void> {
  const { ui } = context;
  const { t } = ui;
  const account = await context.attempt(t('loading'), context.account());
  if (!account) return;
  const to = start.to ?? (await ui.ask(t('askTo')));
  if (!to) return;
  const subject = await ui.ask(t('askSubject'), { value: start.subject });
  if (subject === null) return;
  let text = await ui.write(t('askBody'));
  while (text !== null) {
    const step = await ui.choose(`${t('review')}  ${to} · ${subject || t('noSubject')}`, [
      { value: 'send', label: t('send') }, { value: 'later', label: t('sendLater') }, { value: 'draft', label: t('saveDraft') },
      { value: 'edit', label: t('editBody') }, { value: 'discard', label: t('discard') },
    ]);
    // Back from the last step returns to the text: nothing written is lost by one key.
    if (!step || step.value === 'edit') {
      text = await ui.write(t('askBody'), text);
      continue;
    }
    if (step.value === 'discard') return;
    const message = { accountId: account.id, to: split(to), subject, text };
    if (step.value === 'draft') {
      if (await context.attempt(t('sending'), context.api.drafts.create(message))) return ui.print(t('draftSaved'));
      continue;
    }
    if (step.value === 'later') {
      const typed = await ui.ask(t('askWhen'));
      const when = typed ? context.parse(typed, () => readWhen(typed, 'at')) : null;
      if (!when?.timed) {
        if (when) ui.failure(t('notADate', { text: typed! }));
        continue;
      }
      const result = await context.attempt(t('sending'), context.api.messages.schedule({ ...message, sendAt: isoOrDay(when) }));
      if (result) return say(context, result, to);
      continue;
    }
    const result = await context.attempt(t('sending'), context.api.messages.send(message));
    if (result) return say(context, result, to);
  }
}

export async function reply(context: Context, messageId: string, to: string, replyAll: boolean): Promise<void> {
  const { ui } = context;
  let text = await ui.write(`${ui.t('keyReply')} · ${to}`);
  while (text?.trim()) {
    if (await ui.confirm(`${ui.t('review')}  ${to}`)) {
      const result = await context.attempt(ui.t('sending'), context.api.messages.reply({ messageId, text, ...(replyAll ? { replyAll: true } : {}) }));
      if (result) return say(context, result, to);
    }
    text = await ui.write(`${ui.t('keyReply')} · ${to}`, text);
  }
}

export async function forward(context: Context, messageId: string): Promise<void> {
  const { ui } = context;
  const to = await ui.ask(ui.t('askForward'));
  if (!to) return;
  const text = await ui.write(ui.t('askBody'));
  if (text === null || !(await ui.confirm(`${ui.t('review')}  ${to}`))) return;
  const result = await context.attempt(ui.t('sending'), context.api.messages.forward({ messageId, to: split(to), ...(text.trim() ? { text } : {}) }));
  if (result) say(context, result, to);
}
