export interface ConsoleProfileCandidate {
  id: string;
}

export function selectConsoleStartupProfile<T extends ConsoleProfileCandidate>(
  users: readonly T[],
  lastUserId: string | null,
): T | null;
