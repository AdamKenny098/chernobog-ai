// Expected Nitro topology. Observations in diagnostics are collected independently.
export const expectedServices = Object.freeze([
  { name: 'chernobog.service', scope: 'system', port: 3000, storage: '/var/lib/chernobog/data', auth: 'owner-device gateway' },
  { name: 'chernobog-village.service', scope: 'system', port: 3020, storage: '.local/state/chernobog-village-life', auth: 'dedicated server keys' },
  { name: 'chernobog-agent-host.service', scope: 'system', port: 3021 },
  { name: 'chernobog-phone.service', scope: 'system', port: 3192 },
  { name: 'chernobog-voice.service', scope: 'system', port: 3194, container: 'chernobog-voice', health: '/health' },
  { name: 'chernobog-overseer.service', scope: 'system', port: 3196, storage: '.local/state/chernobog-overseer-final/data', auth: 'device bearer authority' },
  { name: 'chernobog-trade-hall.service', scope: 'user', port: 8765, storage: 'chernobog-trade-hall/data' },
  { name: 'ollama.service', scope: 'system', port: 11434 },
  { name: 'chernobog-mobile-updates.service', scope: 'user', port: 18765, storage: 'chernobog-mobile-updates/updates' },
  { name: 'docker.service', scope: 'system' },
  { name: 'tailscaled.service', scope: 'system' },
]);

export function parseTcpListeners(output) {
  if (output === null) return null;
  return output.split('\n').flatMap(line => {
    const local = line.trim().split(/\s+/)[3];
    const port = Number(local?.match(/:(\d+)$/)?.[1]);
    if (!(port >= 1 && port <= 65535)) return [];
    const processes = [...line.matchAll(/\("([A-Za-z0-9_.-]{1,64})",pid=(\d+)/g)]
      .map(([, name, pid]) => ({ name, pid: Number(pid) }));
    return [{ port, processes, ownershipObserved: processes.length > 0 }];
  });
}
