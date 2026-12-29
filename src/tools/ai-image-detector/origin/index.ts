import type { LifeReport } from '../types.ts';
import { decideOrigin } from './classifier.ts';
import { collectEvidence } from './evidence.ts';

/** Product path ships without a fitted model until independent validation is available. */
export function assessImageOrigin(report: LifeReport) {
  const evidence = collectEvidence(report);
  return { evidence, decision: decideOrigin(evidence) };
}
