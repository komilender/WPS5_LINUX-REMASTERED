interface ActiveGameInfo {
  id: string | number;
  installDir?: string;
}

interface GameSwitchElectronAPI {
  getActiveGameInfo: () => Promise<ActiveGameInfo | null>;
  closeCurrentGame: (installDir?: string) => Promise<{ success: boolean; error?: string }>;
}

export function closeCurrentGameAndWait(
  electronAPI: GameSwitchElectronAPI,
  expectedGameId: string | number,
  options?: {
    timeoutMs?: number;
    pollIntervalMs?: number;
    now?: () => number;
    sleep?: (duration: number) => Promise<void>;
  },
): Promise<{ alreadyClosed: boolean }>;
