import { readFile } from 'node:fs/promises';
import { digest } from '../../tools/release/files.mjs';
import { encode, publicOrigins } from '../remote-config.mjs';
import { privilege } from '../transport.mjs';
import { backendImage } from '../images/catalog.mjs';

const script = name => readFile(new URL('./' + name + '.sh', import.meta.url), 'utf8');
const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";

async function command(config, action, args = []) {
  const { dir, origin } = config;
  const params = [dir, origin, publicOrigins(config).join(','), 'ink-' + digest(dir).slice(0, 12), backendImage, ...args];
  const probe = encode({ command: 'status', origin });
  const body = [privilege, 'set -eu', 'probe=' + probe, await script('inspect'), action].join('\n');
  return 'sh -c ' + quote(body) + ' ink-upgrade ' + params.map(quote).join(' ');
}

export const inspection = config => command(config, 'inspect');

export async function transaction(config, { stage, program, snapshot }) {
  return command(config, await script('apply'), [stage, program.version, program.build, snapshot]);
}
