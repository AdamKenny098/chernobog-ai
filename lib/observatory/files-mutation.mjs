import { execFile } from 'node:child_process';
import { lstat } from 'node:fs/promises';
import { planFilePath } from './file-policy.mjs';

const root = 'managed-storage';
const directory = '/opt/chernobog-observatory';
const helper = directory + '/files_writer_entry.py';
const statePath = '/var/lib/chernobog-observatory-state';
const MAX_BODY = 384 * 1024;
const workflow = Object.freeze({
  mkdir: ['parts'], create: ['parts', 'content'], upload: ['parts', 'content'],
  edit: ['parts', 'content', 'expectedSha256'], rename: ['parts', 'destination'],
  move: ['parts', 'destination'], compress: ['parts', 'destination'],
  trash: ['parts'], restore: ['trashId'], purge: ['trashId', 'confirm'],
  'upload-begin': ['parts', 'uploadId', 'totalBytes', 'sha256'],
  'upload-chunk': ['uploadId', 'offset', 'content'],
  'upload-status': ['uploadId'], 'upload-finish': ['uploadId'], 'upload-cancel': ['uploadId'],
});
let running = false;
let reading = 0;

export function planMutation(input, actor) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(actor ?? '') || !Object.hasOwn(workflow, input.action)) return null;
  const allowed = ['action', ...workflow[input.action]];
  if (Object.keys(input).length !== allowed.length || !allowed.every(key => Object.hasOwn(input, key))) return null;
  const { action, parts, destination, content, expectedSha256, trashId, confirm } = input;
  if (allowed.includes('parts') && !planFilePath(root, parts, action)) return null;
  if (allowed.includes('destination')) {
    if (!planFilePath(root, destination, action) || parts.every((part, i) => part === destination[i])) return null;
    if (action === 'rename' && (parts.length !== destination.length || parts.slice(0, -1).some((part,i) => part !== destination[i]))) return null;
    if (action === 'compress' && !destination.at(-1).toLowerCase().endsWith('.zip')) return null;
  }
  if (allowed.includes('content') && (typeof content !== 'string' || content.length > 349528 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(content) ||
      Buffer.from(content, 'base64').length > 262144)) return null;
  if (action === 'edit' && (typeof expectedSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(expectedSha256))) return null;
  if (allowed.includes('trashId') && (typeof trashId !== 'string' || !/^[a-f0-9]{32}$/.test(trashId))) return null;
  if (action === 'purge' && confirm !== trashId) return null;
  if (allowed.includes('uploadId') && !/^[a-f0-9]{32}$/.test(input.uploadId ?? '')) return null;
  if (action === 'upload-begin' && (!Number.isSafeInteger(input.totalBytes) || input.totalBytes < 0 ||
      input.totalBytes > 1024**3 || !/^[a-f0-9]{64}$/.test(input.sha256 ?? ''))) return null;
  if (action === 'upload-chunk' && (!Number.isSafeInteger(input.offset) || input.offset < 0 || input.offset >= 1024**3 || !content.length)) return null;
  return { ...input, actor };
}

export async function readMutationRequest(request, actor) {
  if (reading >= 4) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  reading++;
  let total = 0;
  const chunks = [];
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('request deadline exceeded')), 5000);
  });
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), deadline]);
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY) return null;
      chunks.push(value);
    }
    return planMutation(JSON.parse(Buffer.concat(chunks).toString('utf8')), actor);
  } catch { return null; }
  finally {
    clearTimeout(timer);
    reading--;
    void reader.cancel().catch(() => undefined);
  }
}

async function trustedInstallation() {
  for (const path of ['/opt', directory]) {
    const info = await lstat(path);
    if (!info.isDirectory() || info.uid !== 0 || info.mode & 0o022) return false;
  }
  for (const path of [helper, directory + '/files_reader.py', directory + '/files_writer.py']) {
    const info = await lstat(path);
    if (!info.isFile() || info.uid !== 0 || info.nlink !== 1 || info.mode & 0o022) return false;
  }
  for (const parent of ['/var', '/var/lib']) {
    const info = await lstat(parent);
    if (!info.isDirectory() || info.uid !== 0 || info.mode & 0o022) return false;
  }
  const info = await lstat(statePath);
  return info.isDirectory() && info.uid === process.geteuid() && !(info.mode & 0o077);
}

export async function callFileWriter(operation, input = null) {
  if (process.platform !== 'linux' || process.geteuid() === 0 || running ||
      !['probe', 'recycle', 'mutate'].includes(operation)) return null;
  running = true;
  try {
    if (!(await trustedInstallation())) return null;
    if (operation === 'mutate') {
      const { actor, ...payload } = input ?? {};
      if (!planMutation(payload, actor)) return null;
    }
    return await new Promise(resolve => {
      const child = execFile('/usr/bin/python3', ['-I', helper, operation], {
        timeout: operation === 'mutate' ? 25000 : 4000, maxBuffer: 512 * 1024, encoding: 'utf8',
        env: { PATH: '/usr/bin:/bin', LC_ALL: 'C.UTF-8' },
      }, (error, stdout) => {
        if (error) return resolve(operation === 'mutate' ? { status: 'uncertain' } : null);
        try {
          const result = JSON.parse(stdout);
          resolve(result?.ok === true && result.data && typeof result.data === 'object' && !Array.isArray(result.data)
            ? result.data : operation === 'mutate' ? { status: 'uncertain' } : null);
        } catch { resolve(operation === 'mutate' ? { status: 'uncertain' } : null); }
      });
      child.stdin?.on('error', () => undefined);
      child.stdin?.end(input === null ? '' : JSON.stringify(input));
    });
  } catch { return null; }
  finally { running = false; }
}
