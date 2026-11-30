const { test, expect, pageUrl } = require('../../fixtures');

test.describe('messaging E2E (multi-context)', () => {
  test('TC-001 @smoke user A message appears for user B in real time', async ({ browser, chat }) => {
    const [a, b] = chat.users;
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    await pageA.goto(pageUrl(a, chat.room.id));
    await pageB.goto(pageUrl(b, chat.room.id));
    await expect(pageB.getByTestId('status')).toHaveText('online');

    await pageA.getByTestId('input').fill('hello B');
    await pageA.getByTestId('send').click();

    await expect(pageB.getByTestId('message')).toHaveText(`${a.name}: hello B`);
    await ctxA.close();
    await ctxB.close();
  });

  test('TC-002 offline user receives missed messages after reconnect', async ({ browser, chat }) => {
    const [a, b] = chat.users;
    const ctxB = await browser.newContext();
    const pageB = await ctxB.newPage();
    await pageB.goto(pageUrl(b, chat.room.id));
    await expect(pageB.getByTestId('status')).toHaveText('online');

    await ctxB.setOffline(true);
    await chat.send(a, 'sent while B offline'); // via API, B cannot see it yet
    await ctxB.setOffline(false);
    await pageB.reload();

    await expect(pageB.getByTestId('message')).toHaveText(`${a.name}: sent while B offline`);
    await ctxB.close();
  });

  test('TC-003 group fan-out reaches all 3 members', async ({ browser, chat }) => {
    const [a, b, c] = chat.users;
    const pages = [];
    for (const u of [b, c]) {
      const p = await (await browser.newContext()).newPage();
      await p.goto(pageUrl(u, chat.room.id));
      await expect(p.getByTestId('status')).toHaveText('online');
      pages.push(p);
    }
    await chat.send(a, 'group hello');
    for (const p of pages) {
      await expect(p.getByTestId('message')).toHaveText(`${a.name}: group hello`);
    }
  });
});
