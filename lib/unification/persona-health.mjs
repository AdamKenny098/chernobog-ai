import { expectedServices } from './inventory.mjs';

export const healthFreshnessMs = 120_000;

const criticalUnits = new Set([
  'chernobog.service', 'chernobog-overseer.service', 'tailscaled.service',
]);

export function companionHealth(snapshot, now = Date.now()) {
  const capturedAt = snapshot.capturedAt;
  const observed = Date.parse(capturedAt);
  const age = now - observed;
  const fresh = Number.isFinite(age) && age >= 0 && age <= healthFreshnessMs;
  const services = expectedServices.map(({ name, scope }) => {
    const current = snapshot.services?.[scope]?.find(unit => unit.name === name);
    const previous = snapshot.staleServices?.find(unit => unit.name === name && unit.scope === scope);
    const state = current && fresh
      ? current.state === 'active' ? 'operational' : current.state === 'failed' ? 'failed' : 'degraded'
      : current || previous ? 'stale' : 'unknown';
    return { name, scope, state, observedAt: current ? capturedAt : previous?.lastSeen ?? null };
  });
  const incidents = services.filter(service => service.state === 'failed' || service.state === 'degraded')
    .map(service => ({
      id: service.scope + '/' + service.name,
      component: service.name,
      severity: service.state === 'failed' && criticalUnits.has(service.name) ? 'critical' : 'warning',
      reason: service.state === 'failed' ? 'service_failed' : 'service_not_active',
      observedAt: service.observedAt,
    }));
  const upstreams = (snapshot.upstreams ?? []).map(({ name, state, lastSuccess }) =>
    ({ name, state: fresh ? state : 'stale', lastSuccess }));
  if (fresh) {
    for (const upstream of upstreams) {
      // A reported transport failure is separate evidence from service manager state.
      if (['unreachable', 'unexpected_status'].includes(upstream.state)) {
        incidents.push({ id: 'upstream/' + upstream.name, component: upstream.name,
          severity: 'warning', reason: upstream.state, observedAt: capturedAt });
      }
    }
  }
  const status = !fresh ? 'stale'
    : incidents.some(item => item.severity === 'critical') ? 'critical'
      : incidents.length ? 'degraded'
        : upstreams.length > 0 && upstreams.every(item => item.state === 'reachable') &&
            services.every(item => item.state === 'operational') ? 'operational' : 'unknown';
  return { status, observedAt: capturedAt ?? null, freshnessSeconds: healthFreshnessMs / 1000, services, upstreams, incidents };
}
