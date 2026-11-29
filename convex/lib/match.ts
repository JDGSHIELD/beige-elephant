// Secret-Santa style draw: everyone gives exactly one gift and gets exactly one.
// Nobody draws themselves, and nobody draws someone in their own household.

export type Person = { id: string; household?: string };

function shuffle<T>(items: T[], random: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function canGive(giver: Person, recipient: Person): boolean {
  if (giver.id === recipient.id) return false;
  const h1 = giver.household?.trim().toLowerCase();
  const h2 = recipient.household?.trim().toLowerCase();
  return !(h1 && h2 && h1 === h2);
}

/**
 * Returns a map of giverId -> recipientId, or null if no valid draw exists
 * (for example, everyone is in the same household).
 */
export function drawNames(
  people: Person[],
  random: () => number = Math.random,
): Map<string, string> | null {
  if (people.length < 2) return null;

  // Randomized backtracking. Fine for family-sized groups (tens of people).
  // Try the most constrained givers first so dead ends show up early.
  for (let attempt = 0; attempt < 50; attempt++) {
    const givers = shuffle(people, random).sort(
      (a, b) =>
        people.filter((p) => canGive(a, p)).length -
        people.filter((p) => canGive(b, p)).length,
    );
    const taken = new Set<string>();
    const result = new Map<string, string>();
    let steps = 0;

    const assign = (i: number): boolean => {
      if (++steps > 20000) return false;
      if (i === givers.length) return true;
      const giver = givers[i];
      for (const r of shuffle(people, random)) {
        if (taken.has(r.id) || !canGive(giver, r)) continue;
        taken.add(r.id);
        result.set(giver.id, r.id);
        if (assign(i + 1)) return true;
        taken.delete(r.id);
        result.delete(giver.id);
      }
      return false;
    };

    if (assign(0)) return result;
  }
  return null;
}
