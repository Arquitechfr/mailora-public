// Prints a login of Pass as environment variables. Everything is decrypted on this machine.
// Permission: vaults:read, with a Pass vault. Run: node pass.mjs "Staging server"
import { oneTimeCode, openVaults, VaultError } from '@mailora/sdk/vaults';

const [name] = process.argv.slice(2);
if (!name) {
  console.error('Usage: node pass.mjs "<item name>"');
  process.exit(2);
}

const quoted = (value) => `'${value.replaceAll("'", `'\\''`)}'`;

try {
  const vaults = await openVaults({ apiKey: process.env.MAILORA_API_KEY });
  const item = await vaults.pass().find(name);
  if (item.type !== 'login') throw new VaultError('not_found', `“${name}” is not a login.`);
  console.log(`export LOGIN_USERNAME=${quoted(item.fields.username)}`);
  console.log(`export LOGIN_PASSWORD=${quoted(item.fields.password)}`);
  const code = oneTimeCode(item);
  if (code) console.log(`export LOGIN_CODE=${quoted(code.code)}`);
  vaults.close();
} catch (error) {
  console.error(`Mailora: ${error.message}`);
  process.exitCode = 1;
}
