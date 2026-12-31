import { CATALOG, type Entry } from './catalog.js';
import { VERSION } from './version.js';

const rows = (lines: [string, string][]): string => {
  const width = Math.min(34, Math.max(...lines.map(([left]) => left.length)));
  return lines.map(([left, right]) => (left.length > width ? `  ${left}\n  ${' '.repeat(width)}  ${right}` : `  ${left.padEnd(width)}  ${right}`)).join('\n');
};

const groups = [...new Set(CATALOG.map((entry) => entry.group))];

export const HELP = `Mailora ${VERSION}

Usage: mailora                    The interactive space
       mailora <command> [options]

${groups.map((group) => `${group}\n${rows(CATALOG.filter((entry) => entry.group === group).map((entry) => [entry.name.padEnd(12), entry.summary]))}`).join('\n\n')}

“mailora <command> --help” lists the actions and options of a command.
Everywhere: --json for a script, --vault <name> when the key opens several vaults.
A value of “-” is read from the standard input: it stays out of the shell history.

Environment
  MAILORA_API_KEY     An API key, used before what “mailora login” saved
  MAILORA_API_URL     Another address than https://api.mailora.me/v1
  MAILORA_CONFIG_DIR  Folder of what “mailora login” saved
  MAILORA_DATA_DIR    Folder of the downloaded versions
  MAILORA_NO_UPDATE   1: never update by itself
  MAILORA_LANG        Language of the interactive space: en, fr, es, de, pt-BR, it

Documentation: https://mailora.me/developers`;

/** Help of one command. */
export function helpOf({ name, summary, args, actions, options, examples }: Entry): string {
  return [
    `${summary}.`,
    `Usage: mailora ${name} ${actions ? '<action> ' : args ? `${args} ` : ''}${options ? '[options]' : ''}`.trimEnd(),
    actions && `Actions\n${rows(actions.map(([action, values, text]) => [`${action} ${values}`.trimEnd(), text]))}`,
    options && `Options\n${rows(options)}`,
    examples && `Examples\n${examples.map((example) => `  ${example}`).join('\n')}`,
  ].filter(Boolean).join('\n\n');
}
