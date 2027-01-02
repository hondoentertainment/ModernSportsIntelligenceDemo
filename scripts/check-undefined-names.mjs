/**
 * Fails when app code uses a name that is never defined. Those build fine and
 * then crash on click. The release typecheck covers only some of the pages.
 */
import { spawnSync } from 'node:child_process';

const result = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['--no-install', 'tsc', '--noEmit', '-p', 'tsconfig.json'],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=8192' } },
);
if (result.error || (result.status !== 0 && !/error TS\d+/.test(result.stdout))) {
  console.error('tsc did not run:', result.error ?? (result.stderr || result.stdout));
  process.exit(1);
}
// Supabase functions run on Deno, archive/ is not shipped, and the tests use Vitest globals.
const undefinedNames = result.stdout
  .split('\n')
  .filter((line) => /error TS(2304|2552|18004):/.test(line) && !/^(supabase|archive|tests)\//.test(line));
if (undefinedNames.length) {
  console.error(`Undefined names:\n${undefinedNames.join('\n')}`);
  process.exit(1);
}
console.log('No undefined names in app code.');
