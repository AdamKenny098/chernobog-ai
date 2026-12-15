const services = {
  overseer: { unit: 'chernobog-overseer.service', routes: { overseer: ['POST', '/api/overseer/chat'], vault: ['POST', '/api/overseer/vault'] } },
  village: { unit: 'chernobog-village.service', routes: { village: ['GET', '/api/agents'], tracker: [['GET', 'PUT'], '/api/project-tracker'], progression: [['GET', 'POST'], '/api/progression'], trade: ['GET', '/api/trade-hall'], 'trade-details': [['GET', 'POST'], '/api/trade-hall/operator'], relationships: [['GET', 'POST'], '/api/relationships'] } },
};

export function readConfig(env = process.env) {
  const resolved = {};
  const ports = new Map();
  for (const [name, definition] of Object.entries(services)) {
    const prefix = 'CHERNOBOG_UNIFICATION_' + name.toUpperCase();
    const raw = env[prefix + '_ORIGIN'];
    let origin = null;
    if (raw) {
      const url = new URL(raw);
      if (!['http:', 'https:'].includes(url.protocol) || !['127.0.0.1', '[::1]'].includes(url.hostname) ||
          url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
        throw new Error('Invalid loopback origin for ' + name);
      }
      const port = url.port || (url.protocol === 'https:' ? '443' : '80');
      const address = url.hostname + ':' + port;
      if (ports.has(address)) throw new Error('Conflicting upstream address for ' + name);
      ports.set(address, name);
      origin = url.origin;
    }
    const tokens = name === 'overseer' ? { overseer: env[prefix + '_TOKEN'], vault: env[prefix + '_TOKEN'] } :
      { tracker: env[prefix + '_TOKEN'], progression: env[prefix + '_PROGRESSION_TOKEN'], relationships: env[prefix + '_PROGRESSION_TOKEN'], 'trade-details': env[prefix + '_PROGRESSION_TOKEN'] };
    resolved[name] = { ...definition, origin, tokens };
  }
  return resolved;
}

export function moduleRoute(config, name) {
  for (const service of Object.values(config)) {
    if (!Object.hasOwn(service.routes, name)) continue;
    const [method, path] = service.routes[name];
    return { origin: service.origin, token: service.tokens[name], methods: [].concat(method), path };
  }
  return null;
}
