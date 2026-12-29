import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';

const limit = 64 * 1024;
const receiptPath = '/var/lib/chernobog-observatory/backup-receipt.json';
const unavailable = () => ({ status: 'unavailable', recoveryVerified: false, entries: [] });
const id = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/.test(value) ? value : null;
const timestamp = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) ? value : null;
const datasets = new Set(['core-state', 'village-state', 'overseer-state', 'phone-state', 'trade-hall-state', 'managed-files', 'foundry-state', 'observatory-state']);
const snapshot = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value : null;

// A job exit status alone is not a recovery record. Only narrowly structured evidence
// from a separately trusted host receipt publisher is admitted; never echo raw text or paths.
export function parseBackupReceipt(raw) {
  try {
    if (typeof raw !== 'string' || Buffer.byteLength(raw) > limit) return unavailable();
    const receipt = JSON.parse(raw);
    if (![1, 2].includes(receipt.version) || !timestamp(receipt.observedAt) || !Array.isArray(receipt.jobs) || receipt.jobs.length > 40) return unavailable();
    const names = new Set();
    const entries = [];
    for (const job of receipt.jobs) {
      if (!id(job?.id) || names.has(job.id)) return unavailable();
      names.add(job.id);
      const lastCandidate = timestamp(job.lastRun);
      const lastRun = lastCandidate && Date.parse(lastCandidate) <= Date.parse(receipt.observedAt) ? lastCandidate : null;
      const outcome = lastRun && ['success', 'failure'].includes(job.outcome) ? job.outcome : 'unknown';
      const snap = snapshot(job.snapshotId);
      const snapshotAt = timestamp(job.snapshotAt);
      const declared = Array.isArray(job.coverage) ? [...new Set(job.coverage.filter(x => datasets.has(x)))] : [];
      // V1 may report a historical coverage declaration but never verifies recovery.
      // V2 requires reviewed membership evidence for the exact snapshot/artifact.
      const verifiedCoverage = receipt.version === 2 && snap && snapshotAt && lastRun &&
        Date.parse(snapshotAt) <= Date.parse(lastRun) && job.coverageEvidence?.snapshotId === snap &&
        id(job.coverageEvidence?.evidenceId) && job.coverageEvidence?.method === 'verified_membership' &&
        Array.isArray(job.coverageEvidence?.datasets);
      const coverage = verifiedCoverage ? declared.filter(x => job.coverageEvidence.datasets.includes(x)) : [];
      const recovery = job.recovery;
      const restored = Array.isArray(recovery?.datasets) ? [...new Set(recovery.datasets.filter(x => datasets.has(x)))] : [];
      const recoveryVerified = Boolean(outcome === 'success' && verifiedCoverage && recovery?.isolated === true && recovery.result === 'passed' &&
        coverage.length === declared.length && recovery.snapshotId === snap && recovery.checksumMatched === true &&
        id(recovery.evidenceId) && timestamp(recovery.verifiedAt) && coverage.length > 0 &&
        coverage.every(x => restored.includes(x)) &&
        lastRun && recovery.backupRunAt === lastRun && Date.parse(lastRun) <= Date.parse(recovery.verifiedAt) &&
        Date.parse(recovery.verifiedAt) <= Date.parse(receipt.observedAt));
      entries.push({
        id: job.id, nextRun: timestamp(job.nextRun), lastRun, outcome, coverage,
        coverageVerified: coverage.length > 0, coverageDeclared: declared,
        snapshotId: snap, snapshotAt,
        recoveryVerified, recovery: recoveryVerified ? { evidenceId: recovery.evidenceId, verifiedAt: recovery.verifiedAt, datasets: restored } : null,
      });
    }
    return { status: 'receipt_reported', observedAt: receipt.observedAt,
      recoveryVerified: entries.length > 0 && entries.every(x => x.recoveryVerified), entries };
  } catch { return unavailable(); }
}

export async function readBackupReceipt(path) {
  if (process.platform !== 'linux' || path !== receiptPath) return unavailable();
  let handle;
  try {
    for (const directory of ['/var', '/var/lib', '/var/lib/chernobog-observatory']) {
      const info = await lstat(directory);
      if (!info.isDirectory() || info.uid !== 0 || (info.mode & 0o022) !== 0) return unavailable();
    }
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const info = await handle.stat();
    // The operator must install the receipt under a trusted, root-owned, non-writable parent.
    // Reject non-root-owned, group/world-writable, oversized, linked and nonregular receipts.
    if (!info.isFile() || info.uid !== 0 || info.nlink !== 1 || (info.mode & 0o022) !== 0 || info.size > limit)
      return unavailable();
    const buffer = Buffer.alloc(limit + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > limit) return unavailable();
    return parseBackupReceipt(buffer.subarray(0, bytesRead).toString('utf8'));
  } catch { return unavailable(); }
  finally { await handle?.close().catch(() => undefined); }
}
