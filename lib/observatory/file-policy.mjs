// Logical path policy only. This is intentionally not a filesystem resolver:
// real operations require descriptor-relative confinement and a verified mount namespace.
const candidateRoot = Object.freeze({ id: 'managed-storage', path: '/srv/chernobog-observatory' });
const protectedMounts = Object.freeze(['/root', '/etc', '/home', '/proc', '/sys', '/dev', '/var/lib', '/run', '/boot', '/srv/storage', '/srv/apps']);
const sensitive = /(?:^|[._ -])(?:credentials?|secrets?|tokens?|passwords?|keys?|keystore|signing|auth|private|database|backups?|state)(?:$|[._ -])/i;
const sensitiveExtension = /\.(?:pem|pfx|p12|jks|key|kdbx|sqlite[0-9]?|db|env|bak|backup)$/i;
const componentPattern = /^[A-Za-z0-9][A-Za-z0-9_. -]{0,127}$/;
const actions = new Set(['list', 'metadata', 'preview', 'download', 'scan', 'chunk', 'mkdir', 'create', 'upload', 'upload-begin', 'edit', 'rename', 'move', 'trash', 'restore', 'purge', 'compress']);
const readActions = new Set(['list', 'metadata', 'preview', 'download', 'scan', 'chunk']);

export function isManagedComponent(name) {
  return typeof name === 'string' && componentPattern.test(name) &&
    !name.endsWith('.') && !name.endsWith(' ') &&
    !sensitive.test(name) && !sensitiveExtension.test(name);
}

export function planFilePath(rootId, components, action) {
  if (rootId !== candidateRoot.id || !actions.has(action) || !Array.isArray(components) ||
      components.length > 32 || !Array.from(components).every(isManagedComponent) ||
      components.join('/').length > 1024) return null;
  if (components.length === 0 && !['list', 'metadata', 'scan'].includes(action)) return null;
  return { rootId, rootPath: candidateRoot.path, components: [...components], action,
    mutation: !readActions.has(action) };
}

export function fileRootProjection() {
  return {
    status: 'awaiting_host_verification',
    roots: [{ id: candidateRoot.id, path: candidateRoot.path, status: 'unverified', readable: false, writable: false },
      ...protectedMounts.map(path => ({ path, status: 'restricted', readable: false, writable: false }))],
    note: 'Unlisted paths are restricted. Candidate roots require effective permission and content-boundary verification.',
  };
}
