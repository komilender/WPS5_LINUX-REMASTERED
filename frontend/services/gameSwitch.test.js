const assert = require('node:assert/strict');
const test = require('node:test');
const { closeCurrentGameAndWait } = require('./gameSwitch');

test('switch proceeds without a close request if the previous game has already exited', async () => {
  let closeCalls = 0;
  const result = await closeCurrentGameAndWait({
    getActiveGameInfo: async () => null,
    closeCurrentGame: async () => {
      closeCalls += 1;
      return { success: true };
    },
  }, 'old-game');

  assert.deepEqual(result, { alreadyClosed: true });
  assert.equal(closeCalls, 0);
});

test('closes the expected game and waits until its process session ends', async () => {
  let reads = 0;
  let closePath;
  const result = await closeCurrentGameAndWait({
    getActiveGameInfo: async () => {
      reads += 1;
      return reads < 3 ? { id: 'old-game', installDir: '/games/old' } : null;
    },
    closeCurrentGame: async (installDir) => {
      closePath = installDir;
      return { success: true };
    },
  }, 'old-game', { sleep: async () => {} });

  assert.deepEqual(result, { alreadyClosed: false });
  assert.equal(closePath, '/games/old');
  assert.equal(reads, 3);
});

test('refuses to terminate a different active game', async () => {
  let closeCalls = 0;
  await assert.rejects(
    closeCurrentGameAndWait({
      getActiveGameInfo: async () => ({ id: 'other-game' }),
      closeCurrentGame: async () => {
        closeCalls += 1;
        return { success: true };
      },
    }, 'old-game'),
    (error) => error.code === 'other-game-active',
  );
  assert.equal(closeCalls, 0);
});

test('reports close failures and timeout instead of launching over a running game', async () => {
  await assert.rejects(
    closeCurrentGameAndWait({
      getActiveGameInfo: async () => ({ id: 'old-game' }),
      closeCurrentGame: async () => ({ success: false, error: 'permission denied' }),
    }, 'old-game'),
    /permission denied/,
  );

  let time = 0;
  await assert.rejects(
    closeCurrentGameAndWait({
      getActiveGameInfo: async () => ({ id: 'old-game' }),
      closeCurrentGame: async () => ({ success: true }),
    }, 'old-game', {
      timeoutMs: 2,
      pollIntervalMs: 1,
      now: () => time,
      sleep: async (duration) => { time += duration; },
    }),
    (error) => error.code === 'close-timeout',
  );
});
