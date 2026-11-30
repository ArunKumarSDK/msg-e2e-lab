const { test, expect } = require('../../fixtures');

test.describe('messages API', () => {
  test('TC-004 @smoke POST /messages is idempotent on clientId', async ({ request, chat }) => {
    const [a] = chat.users;
    const body = { roomId: chat.room.id, clientId: 'dup-1', text: 'once' };
    const headers = { authorization: `Bearer ${a.token}` };
    const r1 = await request.post('/messages', { data: body, headers });
    const r2 = await request.post('/messages', { data: body, headers });
    expect(r1.status()).toBe(202);
    expect(r2.status()).toBe(200);
    expect((await r2.json()).id).toBe((await r1.json()).id);

    await expect
      .poll(async () => {
        const res = await request.get(`/rooms/${chat.room.id}/messages`, { headers });
        return (await res.json()).length;
      })
      .toBe(1);
  });

  test('TC-005 per-room ordering holds under 50 rapid sends', async ({ request, chat }) => {
    const [a] = chat.users;
    const headers = { authorization: `Bearer ${a.token}` };
    const sent = await Promise.all(Array.from({ length: 50 }, (_, i) => chat.send(a, `m${i}`)));
    const seqs = sent.map((m) => m.seq).sort((x, y) => x - y);
    expect(seqs).toEqual(Array.from({ length: 50 }, (_, i) => i + 1)); // no gaps/dupes

    await expect
      .poll(async () => (await (await request.get(`/rooms/${chat.room.id}/messages`, { headers })).json()).length)
      .toBe(50);
    const stored = await (await request.get(`/rooms/${chat.room.id}/messages`, { headers })).json();
    const storedSeq = stored.map((m) => m.seq);
    expect(storedSeq).toEqual([...storedSeq].sort((x, y) => x - y)); // delivered in order
  });

  test('TC-011 rejects non-members and missing auth', async ({ request, chat, baseURL }) => {
    const { call } = require('../../tools/testdata/seed');
    const outsider = await call(baseURL, 'POST', '/users', { name: `${chat.namespace}-outsider` });
    const r = await request.post('/messages', {
      data: { roomId: chat.room.id, clientId: 'x', text: 'nope' },
      headers: { authorization: `Bearer ${outsider.token}` },
    });
    expect(r.status()).toBe(403);
    const r2 = await request.post('/messages', { data: { roomId: chat.room.id, clientId: 'x', text: 'nope' } });
    expect(r2.status()).toBe(401);
  });
});
