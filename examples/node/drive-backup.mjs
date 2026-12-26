// Sends a local file to Drive, encrypted on this machine. Sent again, it adds a version.
// Permission: vaults:write, with a Drive space. Run: node drive-backup.mjs ./dump.sql /Backups
import { openAsBlob } from 'node:fs';
import { basename } from 'node:path';
import { openVaults } from '@mailora/sdk/vaults';

const [file, folder = '/Backups'] = process.argv.slice(2);
if (!file) {
  console.error('Usage: node drive-backup.mjs <file> [folder]');
  process.exit(2);
}

try {
  const vaults = await openVaults({ apiKey: process.env.MAILORA_API_KEY });
  const saved = await vaults.drive().write(`${folder}/${basename(file)}`, await openAsBlob(file));
  console.log(`${saved.path} saved (${saved.size} bytes)`);
  vaults.close();
} catch (error) {
  console.error(`Mailora: ${error.message}`);
  process.exitCode = 1;
}
