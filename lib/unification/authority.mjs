export class AuthorityUnavailable extends Error {}

export async function authenticateOwnerDevice(request, env = process.env) {
  const credential = request.headers.get('authorization');
  if (!credential || !/^Bearer [A-Za-z0-9._~+/-]{32,256}={0,2}$/i.test(credential)) throw new Error('Rejected');
  try {
    const origin = new URL(env.CHERNOBOG_UNIFICATION_OVERSEER_ORIGIN);
    if (origin.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(origin.hostname) ||
        origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
      throw new AuthorityUnavailable();
    }
    const response = await fetch(new URL('/api/personal-assistance/mobile/session', origin), {
      headers: { Authorization: credential, Accept: 'application/json' },
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3000),
    });
    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel();
      return null;
    }
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
      await response.body?.cancel();
      throw new AuthorityUnavailable();
    }
    const { ok, device } = await response.json();
    if (ok !== true || device?.status !== 'active' || device.revokedAt !== null ||
        typeof device.deviceId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(device.deviceId)) {
      throw new AuthorityUnavailable();
    }
    return { deviceId: device.deviceId };
  } catch {
    throw new AuthorityUnavailable();
  }
}
