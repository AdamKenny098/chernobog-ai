import { execFile } from 'node:child_process';
import { lstat } from 'node:fs/promises';
import { promisify } from 'node:util';
import { planFilePath } from './file-policy.mjs';

const exec = promisify(execFile);
const helper = '/opt/chernobog-observatory/files_reader.py';
let active = 0;
const allowed = new Set(['list', 'metadata', 'preview', 'download', 'scan', 'chunk']);

export async function readManagedFile(rootId, action, components, range) {
  const plan = planFilePath(rootId, components, action);
  if (!plan || !allowed.has(action) || process.platform !== 'linux' || active >= 2) return null;
  if (action === 'chunk' && (!Number.isSafeInteger(range?.offset) || range.offset < 0 || range.offset > 2**40 ||
      !(range.revision === '-' && range.offset === 0) && !/^[a-f0-9]{64}$/.test(range.revision ?? ''))) return null;
  active++;
  try {
    for (const directory of ['/opt', '/opt/chernobog-observatory']) {
      const info = await lstat(directory);
      if (!info.isDirectory() || info.uid !== 0 || (info.mode & 0o022) !== 0) return null;
    }
    const info = await lstat(helper);
    if (!info.isFile() || info.uid !== 0 || info.nlink !== 1 || (info.mode & 0o022) !== 0) return null;
    const args = action === 'chunk' ? [String(range.offset), range.revision, ...plan.components] : plan.components;
    const response = await exec('/usr/bin/python3', ['-I', helper, action, ...args], {
      timeout: 3500, maxBuffer: 512 * 1024, encoding: 'utf8',
      env: { PATH: '/usr/bin:/bin', LC_ALL: 'C.UTF-8' },
    });
    const result = JSON.parse(response.stdout);
    return result?.ok === true && result.data && typeof result.data === 'object' && !Array.isArray(result.data)
      ? result.data : null;
  } catch { return null; }
  finally { active--; }
}
