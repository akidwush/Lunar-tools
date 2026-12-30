import type { LifeReport } from '../types.ts';
import { collectEvidence, type QualityReason } from './evidence.ts';
import { estimateProbability, rasterSignals } from './probability.ts';
import { VALIDATED_MODEL } from './validated-model.ts';

type Reason = QualityReason | 'calibration-not-validated' | 'outside-calibration';
interface SourceQuality {
  readonly width: number;
  readonly height: number;
  readonly opaqueCoverage: number;
  readonly visibleCoverage: number;
  readonly normalized: boolean;
}

export function assessImageOrigin(report: LifeReport, source?: SourceQuality) {
  const measured = collectEvidence(report);
  const evidence = source ? {...measured, opaqueCoverage:source.opaqueCoverage} : measured;
  const reasons: Reason[] = measured.quality.filter(reason => reason === 'small-overview' || reason === 'dimension-conflict');
  if (source && Math.min(source.width, source.height) < 32 && !reasons.includes('small-overview')) {
    reasons.push('small-overview');
  }
  if (source && source.visibleCoverage < 0.15) reasons.push('low-opaque-coverage');
  const signals = source?.normalized ? rasterSignals(report, measured) : null;
  const estimate = reasons.length ? null : estimateProbability(signals, VALIDATED_MODEL);
  if (!estimate && reasons.length === 0) {
    reasons.push(!VALIDATED_MODEL ? 'calibration-not-validated' : !signals ? 'missing-features' : 'outside-calibration');
  }
  return { evidence, estimate, reasons };
}
