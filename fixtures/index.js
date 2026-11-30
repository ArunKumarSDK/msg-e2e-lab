// Shared fixtures: isolated seeded data per test + admin helpers for white-box/chaos checks.
const base = require('@playwright/test');
const { seed, call } = require('../tools/testdata/seed');
const allure = require('allure-js-commons');

exports.test = base.test.extend({
  // auto fixture: label every test for the Allure dashboard (layer grouping and TC ids; @tags are added by allure-playwright)
  _labels: [
    async ({}, use, testInfo) => {
      await allure.parentSuite(testInfo.project.name); // api | e2e | integration | chaos
      const tc = testInfo.title.match(/TC-\d+/);
      if (tc) await allure.tag(tc[0]);
      await use();
    },
    { auto: true },
  ],
  // each test gets its own namespace => safe under fullyParallel
  chat: async ({ baseURL }, use, testInfo) => {
    const namespace = `w${testInfo.workerIndex}-${testInfo.testId.slice(0, 6)}-${Date.now() % 100000}`;
    const data = await seed(baseURL, { namespace, users: 3 });
    const send = (user, text, clientId = crypto.randomUUID()) =>
      call(baseURL, 'POST', '/messages', { roomId: data.room.id, clientId, text }, user.token);
    await use({ ...data, send });
  },
  // admin: same API for both modes. memory mode -> /admin/fault on the app;
  // real mode (TOXIPROXY_URL set) -> toxiproxy: brokerDown disables the kafka proxy, latencyMs adds a latency toxic on postgres.
  admin: async ({ baseURL }, use) => {
    const TOXI = process.env.TOXIPROXY_URL;
    const toxi = async (method, path, body) => {
      const r = await fetch(TOXI + path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
      if (!r.ok && r.status !== 404) throw new Error(`toxiproxy ${method} ${path} -> ${r.status}`);
    };
    const fault = async (f) => {
      if (!TOXI) return call(baseURL, 'POST', '/admin/fault', f);
      if ('brokerDown' in f) await toxi('POST', '/proxies/kafka', { enabled: !f.brokerDown });
      if ('latencyMs' in f) {
        await toxi('DELETE', '/proxies/postgres/toxics/lat');
        if (f.latencyMs) {
          await toxi('POST', '/proxies/postgres/toxics', { name: 'lat', type: 'latency', stream: 'downstream', attributes: { latency: f.latencyMs } });
        }
      }
    };
    const admin = {
      state: () => call(baseURL, 'GET', '/admin/state'),
      fault,
      reset: () => (TOXI ? fault({ brokerDown: false, latencyMs: 0 }) : call(baseURL, 'POST', '/admin/reset', {})),
    };
    await use(admin);
    await admin.reset(); // never leak faults into other tests
  },
});
exports.expect = base.expect;
exports.pageUrl = (user, roomId) => `/?token=${user.token}&room=${roomId}`;
