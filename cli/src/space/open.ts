import { SPACE_NODE } from '../commands/doctor.js';
import { HELP } from '../help.js';
import { line, note, type Io } from '../io.js';
import { compareVersions } from '../update/versions.js';

/** The interactive space, or the help where a terminal cannot show it. */
export async function openSpace(io: Io): Promise<number> {
  const { node } = process.versions;
  const recent = compareVersions(node, SPACE_NODE) >= 0;
  if (recent && io.env.TERM !== 'dumb') return (await import('./app.js')).runSpace(io);
  line(io, HELP);
  if (!recent) note(io, `\nThe interactive space needs Node.js ${SPACE_NODE} or later, this is ${node}. Every command works.`);
  return 0;
}
