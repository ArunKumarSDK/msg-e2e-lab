// Fault-injection scenarios. Faults are global on the app, so these run serially (see playwright.config.js).
const { test, expect } = require('../../fixtures');

test.describe.configure({ mode: 'serial' });

test.describe('chaos', () => {
  test('TC-008 broker down: sends are accepted, nothing lost, delivered after recovery', async ({ chat, admin }) => {
    test.setTimeout(90_000); // real Kafka consumer needs time to rejoin its group
    const [a] = chat.users;
    await admin.fault({ brokerDown: true });

    const sent = [];
    for (let i = 0; i < 10; i++) sent.push(await chat.send(a, `during-outage-${i}`));
    expect(sent).toHaveLength(10); // accepted (202) while broker is down

    // while down: nothing persisted, everything buffered
    const during = await admin.state();
    expect(during.stored.filter((m) => m.roomId === chat.room.id)).toHaveLength(0);
    expect(during.outbox).toBeGreaterThanOrEqual(10);

    await admin.fault({ brokerDown: false }); // recovery

    await expect
      .poll(async () => (await admin.state()).stored.filter((m) => m.roomId === chat.room.id).length, { timeout: 60_000 })
      .toBe(10);
    const after = await admin.state();
    const order = after.stored.filter((m) => m.roomId === chat.room.id).map((m) => m.seq);
    expect(order).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); // order preserved across the outage
  });

  test('TC-009 injected 300ms latency: send p95 stays inside the 1s SLO', async ({ chat, admin }) => {
    const [a] = chat.users;
    await admin.fault({ latencyMs: 300 });
    const times = [];
    for (let i = 0; i < 20; i++) {
      const t0 = Date.now();
      await chat.send(a, `slow${i}`);
      times.push(Date.now() - t0);
    }
    times.sort((x, y) => x - y);
    const p95 = times[Math.ceil(times.length * 0.95) - 1];
    console.log(`TC-009 p95=${p95}ms`);
    expect(p95).toBeGreaterThanOrEqual(300); // fault really applied
    expect(p95).toBeLessThan(1000); // SLO
  });
});
