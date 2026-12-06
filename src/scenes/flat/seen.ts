/**
 * Story beats this browser has already seen, kept across playthroughs (localStorage, not the
 * save slot): NEW GAME and PLAY AGAIN clear the save and the story flags, but a player who
 * has sat through P.1's opening or P.2's title cards once may skip them the next time
 * (FEEL r4 #6, ENG r4 #8). A first playthrough never offers the skip.
 * Ids in use: `p1.opening` (marked when the move is handed over at "Closet. Now."),
 * `p2.title` (marked when the title cards have played to their end).
 * Storage blocked or full: nothing is remembered and nothing breaks (the beat plays as on a
 * first run).
 * Unreal: a profile-level USaveGame (not the story slot) holding the set of seen beat ids.
 */
const KEY = 'distortedLight.seen.v1';

function read(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    const v: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Whether beat `id` has been seen to its end in this browser before. */
export function hasSeen(id: string): boolean {
  return read().includes(id);
}

/** Remember that beat `id` has been seen (idempotent). */
export function markSeen(id: string): void {
  const list = read();
  if (list.includes(id)) return;
  list.push(id);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage blocked: the beat simply stays unskippable */
  }
}
