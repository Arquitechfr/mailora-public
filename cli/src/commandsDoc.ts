import { CATALOG, type Entry } from './catalog.js';

const escaped = (text: string) => text.replaceAll('|', '\\|');
const prose = (text: string) => escaped(text).replaceAll('<', '\\<');
const table = (head: string, rows: [string, string][]) => [`| ${head} | |`, '| --- | --- |', ...rows.map(([left, right]) => `| \`${escaped(left)}\` | ${prose(right)} |`)].join('\n');

function section({ name, summary, args, actions, options, examples }: Entry): string {
  return [
    `### ${name}`,
    `${summary}.`,
    '```bash\n' + (examples ?? [`mailora ${[name, actions?.[0]?.[0], args].filter(Boolean).join(' ')}`]).join('\n') + '\n```',
    actions && table('Action', actions.map(([action, values, text]) => [`${action} ${values}`.trimEnd(), text])),
    options && table('Option', options),
  ].filter(Boolean).join('\n\n');
}

/** `docs/commands.md` of the public repository, written from the list the program itself reads. */
export function commandsDoc(): string {
  const groups = [...new Set(CATALOG.map((entry) => entry.group))];
  const ofGroup = (group: Entry['group']) => CATALOG.filter((entry) => entry.group === group);
  return `# Commands

\`mailora\` alone opens the [interactive space](interactive-space.md). Followed by a command, it answers and ends, for a script or a quick question.

${groups.map((group) => `**${group}**: ${ofGroup(group).map(({ name }) => `[\`${name}\`](#${name})`).join(', ')}`).join('  \n')}

Everywhere:

- \`--help\` lists the actions and options of a command.
- \`--json\` prints data for a script. Errors are then JSON too, on the standard error.
- \`--vault <name>\` chooses a vault when the key opens several.
- A value of \`-\` is read from the standard input: it stays out of the history of your shell.
- A date reads \`2026-12-31\`, \`"2026-12-31 14:00"\`, \`today\`, \`"tomorrow 9:30"\`, \`+2h\` or \`+3d\`.
- Exit codes: 0 done, 1 failed, 2 wrong use.

${groups.map((group) => `## ${group}\n\n${ofGroup(group).map(section).join('\n\n')}`).join('\n\n')}

<!-- Written by the program itself: pnpm --filter @mailora/cli captures -->
`;
}
