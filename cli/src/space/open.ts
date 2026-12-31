import { SPACE_NODE } from '../commands/doctor.js';
import { HELP } from '../help.js';
import { line, note, type Io } from '../io.js';
import { compareVersions } from '../update/versions.js';

const recent = (): boolean => compareVersions(process.versions.node, SPACE_NODE) >= 0;

/** True where the terminal and Node.js can show the interactive space. */
export const spaceRuns = ({ env }: Io): boolean => recent() && env.TERM !== 'dumb';

/** The interactive space, or the help where a terminal cannot show it. */
export async function openSpace(io: Io, options: { signIn?: boolean } = {}): Promise<number> {
  if (spaceRuns(io)) return (await import('./app.js')).runSpace(io, undefined, options);
  line(io, HELP);
  if (!recent()) note(io, `\nThe interactive space needs Node.js ${SPACE_NODE} or later, this is ${process.versions.node}. Every command works.`);
  return 0;
}
