// White-box checks: assert on the broker log and the store, not just the API response.
const { test, expect } = require('../../fixtures');

test.describe('broker -> store pipeline', () => {
  test('TC-006 every message is in both the broker log and the store, and they match', async ({ chat, admin }) => {
    const [a] = chat.users;
    const sent = await Promise.all([1, 2, 3, 4, 5].map((i) => chat.send(a, `p${i}`)));
    const ids = sent.map((m) => m.id).sort();

    await expect
      .poll(async () => {
        const s = await admin.state();
        return s.stored.filter((m) => m.roomId === chat.room.id).length;
      })
      .toBe(5);

    const s = await admin.state();
    const pick = (arr) => arr.filter((m) => m.roomId === chat.room.id).map((m) => m.id).sort();
    expect(pick(s.brokerLog)).toEqual(ids);
    expect(pick(s.stored)).toEqual(ids);
  });

  test('TC-007 outbox/consumer lag drains to zero after a burst', async ({ chat, admin }) => {
    const [a] = chat.users;
    await Promise.all(Array.from({ length: 100 }, (_, i) => chat.send(a, `burst${i}`)));
    await expect.poll(async () => (await admin.state()).outbox, { timeout: 10_000 }).toBe(0);
  });
});
