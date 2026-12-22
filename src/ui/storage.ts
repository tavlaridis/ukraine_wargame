/**
 * Browser storage that never throws. Reading or even naming localStorage can
 * fail (blocked by privacy settings, sandboxed frames, storage full); the game
 * then plays on without remembering anything.
 */
export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Store a value, or remove it with null. False if the browser refused. */
export function writeStored(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
