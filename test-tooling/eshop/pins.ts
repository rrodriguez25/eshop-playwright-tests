/**
 * The suite's eShop pins against the fork: ESHOP_REF should be the fork's main, and ESHOP_SEEDED_REF
 * the head of seeded-faults, sitting on ESHOP_REF (docs/seeded-faults.md, "When ESHOP_REF moves").
 * Pure: `pnpm eshop:pins` (scripts/check-eshop-pins.ts) reads the workflow and the fork clone.
 */

/** The fork clone's side, read after a fetch. */
export interface ForkState {
  /** origin/main. */
  forkMain: string;
  /** origin/seeded-faults. */
  seededHead: string;
  /** Commits on origin/main past ESHOP_REF. */
  mainAheadOfRef: number;
  /** Whether ESHOP_REF is an ancestor of ESHOP_SEEDED_REF. */
  refUnderSeeded: boolean;
}

export interface Pins {
  eshopRef: string;
  seededRef: string;
}

const WORKFLOW = '.github/workflows/setup-eshop-tests.yml';

/** ESHOP_REF and ESHOP_SEEDED_REF from the workflow's text. Throws naming the file and the variable when either isn't a 40-character sha. */
export function readPins(workflowText: string): Pins {
  const sha = (name: string): string => {
    const match = workflowText.match(new RegExp(`^\\s*${name}:\\s*([0-9a-f]+)\\s*$`, 'm'));
    if (match?.[1]?.length !== 40) throw new Error(`${WORKFLOW}: ${name} must be a 40-character commit`);
    return match[1];
  };
  return { eshopRef: sha('ESHOP_REF'), seededRef: sha('ESHOP_SEEDED_REF') };
}

const short = (sha: string) => sha.slice(0, 7);

/** Every check, in order, each line starting `ok` or `FAIL`. ok is false if any line failed. */
export function pinReport(pins: Pins, fork: ForkState): { ok: boolean; lines: string[] } {
  const checks: [boolean, string][] = [];
  if (fork.forkMain === pins.eshopRef) {
    checks.push([true, `ESHOP_REF ${short(pins.eshopRef)} is the fork's main`]);
  } else {
    const ahead = fork.mainAheadOfRef === 1 ? '1 commit' : `${fork.mainAheadOfRef} commits`;
    checks.push([false, `ESHOP_REF ${short(pins.eshopRef)}; the fork's main is ${ahead} ahead: catch up first (docs/seeded-faults.md, "When ESHOP_REF moves")`]);
  }
  if (fork.seededHead !== pins.seededRef) {
    checks.push([false, `ESHOP_SEEDED_REF ${short(pins.seededRef)} is not seeded-faults (${short(fork.seededHead)}): move one to the other`]);
  } else if (!fork.refUnderSeeded) {
    checks.push([false, `ESHOP_SEEDED_REF ${short(pins.seededRef)} is seeded-faults but not on ESHOP_REF: rebase seeded-faults onto ESHOP_REF`]);
  } else {
    checks.push([true, `ESHOP_SEEDED_REF ${short(pins.seededRef)} is seeded-faults, on ESHOP_REF`]);
  }
  return { ok: checks.every(([passed]) => passed), lines: checks.map(([passed, line]) => `${passed ? 'ok  ' : 'FAIL'} ${line}`) };
}
