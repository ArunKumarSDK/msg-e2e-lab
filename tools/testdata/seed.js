// Self-service test data tool.
// Library: const { seed } = require('./seed'); await seed(baseURL, { namespace, users: 3 })
// CLI:     node tools/testdata/seed.js --users 3 --namespace demo
// Every user is prefixed with the namespace so parallel workers/teams never collide.
'use strict';

async function call(baseURL, method, path, body, token) {
  const res = await fetch(baseURL + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  return res.json();
}

async function seed(baseURL, { namespace = 'ns', users = 2 } = {}) {
  const created = [];
  for (let i = 0; i < users; i++) {
    created.push(await call(baseURL, 'POST', '/users', { name: `${namespace}-user${i + 1}` }));
  }
  const [owner, ...rest] = created;
  const room = await call(baseURL, 'POST', '/rooms', { members: rest.map((u) => u.id) }, owner.token);
  return { namespace, users: created, room };
}

module.exports = { seed, call };

if (require.main === module) {
  const arg = (k, d) => {
    const i = process.argv.indexOf(`--${k}`);
    return i > -1 ? process.argv[i + 1] : d;
  };
  seed(arg('base', process.env.BASE_URL || 'http://localhost:3000'), {
    namespace: arg('namespace', `cli-${Date.now()}`),
    users: Number(arg('users', 2)),
  }).then((r) => console.log(JSON.stringify(r, null, 2)));
}
