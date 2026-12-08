/**
 * Demo grading ROI from the seeded grade ladder.
 * The fee is a disclosed stand-in, not a PSA, BGS, or SGC invoice.
 */
import { byGrade, type GradeRung } from './universe';
import type { Grader } from './schema';

export const DEMO_GRADING_FEE_USD = 25;

export interface GradingRoiRead {
  heldLabel: string;
  heldValue: number | null;
  rawLabel: string;
  rawValue: number | null;
  gemLabel: string;
  gemValue: number | null;
  fee: number;
  netToGem: number | null;
  roiToGem: number | null;
  alreadyGem: boolean;
  disclosure: string;
}

function findRung(rungs: readonly GradeRung[], grader: Grader, grade: string | null): GradeRung | null {
  return rungs.find((rung) => rung.grader === grader && (rung.grade ?? '') === (grade ?? '')) ?? null;
}

export function gradingRoi(cardId: string, held?: { grader: Grader; grade: string | null }): GradingRoiRead {
  const rungs = byGrade(cardId);
  const heldRung = held ? findRung(rungs, held.grader, held.grade) : (rungs.find((rung) => rung.held) ?? null);
  const raw = findRung(rungs, 'RAW', null);
  const gem = findRung(rungs, 'PSA', '10');
  const rawValue = raw?.value ?? null;
  const gemValue = gem?.value ?? null;
  const fee = DEMO_GRADING_FEE_USD;
  const netToGem = rawValue != null && gemValue != null ? Math.round((gemValue - rawValue - fee) * 100) / 100 : null;
  const basis = rawValue != null ? rawValue + fee : null;
  const roiToGem = netToGem != null && basis != null && basis > 0 ? netToGem / basis : null;
  const alreadyGem = heldRung != null && heldRung.grader === 'PSA' && heldRung.grade === '10';
  return {
    heldLabel: heldRung?.label ?? 'This grade',
    heldValue: heldRung?.value ?? null,
    rawLabel: raw?.label ?? 'Raw',
    rawValue,
    gemLabel: gem?.label ?? 'PSA 10',
    gemValue,
    fee,
    netToGem,
    roiToGem,
    alreadyGem,
    disclosure: alreadyGem
      ? `This copy is already the gem rung on the demo ladder. A raw copy to ${gem?.label ?? 'PSA 10'} still shows a $${fee} demo grading fee. Not a submission quote and not a live Card Ladder comparison.`
      : `Demo ladder from raw to ${gem?.label ?? 'PSA 10'} after a $${fee} grading fee. Not a PSA invoice and not a live Card Ladder or Sports Card Investor grade comparison.`,
  };
}
