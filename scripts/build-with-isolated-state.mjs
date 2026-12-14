import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

const root = await mkdtemp(join(tmpdir(), 'chernobog-build-'));
try {
  const data = join(root, 'data');
  const vault = join(root, 'vault');
  await Promise.all([mkdir(data), mkdir(vault)]);
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'build', ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { ...process.env, CHERNOBOG_DATA_DIR: data, CHERNOBOG_VAULT_PATH: vault },
  });
  const result = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 1));
  });
  process.exitCode = result;
} finally {
  await rm(root, { recursive: true, force: true });
}
