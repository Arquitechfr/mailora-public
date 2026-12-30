import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { credentialsPath } from '../credentials.js';
import type { Io } from '../io.js';
import { de } from './texts/de.js';
import { en, type Texts } from './texts/en.js';
import { es } from './texts/es.js';
import { fr } from './texts/fr.js';
import { it } from './texts/it.js';
import { ptBR } from './texts/pt-BR.js';

export const LANGUAGES = { en, fr, es, de, 'pt-BR': ptBR, it } satisfies Record<string, Texts>;
export type Language = keyof typeof LANGUAGES;
export const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch', 'pt-BR': 'Português (Brasil)', it: 'Italiano' };

export type Translate = (key: keyof Texts, values?: Record<string, string | number>) => string;

export const translator = (language: Language): Translate => (key, values = {}) =>
  (LANGUAGES[language][key] as string).replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));

const settingsPath = (io: Io) => join(dirname(credentialsPath(io)), 'settings.json');

/** Closest language we speak: `fr_CA.UTF-8` gives French, an unknown one gives English. */
export function closest(tag: string | undefined): Language | null {
  const wanted = tag?.replace(/[._@].*$/, '').slice(0, 2).toLowerCase();
  return (Object.keys(LANGUAGES) as Language[]).find((language) => language.slice(0, 2) === wanted) ?? null;
}

/** `MAILORA_LANG`, the choice made with /language, then the language of the computer. */
export async function findLanguage(io: Io): Promise<Language> {
  const { env } = io;
  const saved = await readFile(settingsPath(io), 'utf8').then((raw) => (JSON.parse(raw) as { language?: string }).language).catch(() => undefined);
  return closest(env.MAILORA_LANG) ?? closest(saved) ?? closest(env.LC_ALL || env.LC_MESSAGES || env.LANG) ?? closest(Intl.DateTimeFormat().resolvedOptions().locale) ?? 'en';
}

export async function saveLanguage(io: Io, language: Language): Promise<void> {
  const path = settingsPath(io);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, `${JSON.stringify({ language }, null, 2)}\n`, { mode: 0o600 });
}
