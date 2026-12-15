function createSwitchError(code, message) {
  const error = new Error(message || code);
  error.code = code;
  return error;
}

async function closeCurrentGameAndWait(
  electronAPI,
  expectedGameId,
  {
    timeoutMs = 30_000,
    pollIntervalMs = 200,
    now = Date.now,
    sleep = (duration) => new Promise((resolve) => setTimeout(resolve, duration)),
  } = {},
) {
  if (
    !electronAPI
    || typeof electronAPI.getActiveGameInfo !== 'function'
    || typeof electronAPI.closeCurrentGame !== 'function'
  ) {
    throw createSwitchError('unavailable');
  }

  const activeGame = await electronAPI.getActiveGameInfo();
  if (!activeGame) return { alreadyClosed: true };
  if (String(activeGame.id) !== String(expectedGameId)) {
    throw createSwitchError('other-game-active');
  }

  const closeResult = await electronAPI.closeCurrentGame(activeGame.installDir);
  if (!closeResult?.success) {
    throw createSwitchError('close-failed', closeResult?.error);
  }

  const timeoutAt = now() + timeoutMs;
  while (true) {
    const remainingGame = await electronAPI.getActiveGameInfo();
    if (!remainingGame) return { alreadyClosed: false };
    if (String(remainingGame.id) !== String(expectedGameId)) {
      throw createSwitchError('other-game-active');
    }
    if (now() >= timeoutAt) break;
    await sleep(pollIntervalMs);
  }

  throw createSwitchError('close-timeout');
}

module.exports = { closeCurrentGameAndWait };
