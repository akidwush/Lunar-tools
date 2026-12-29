import type { LifeReport } from '../types.ts';

const SCALARS = [
  { id: 'spectrum.flatness', label: 'Kerataan spektrum', unit: 'rasio 0–1' },
  { id: 'spectrum.peak-fraction', label: 'Energi puncak spektrum', unit: 'rasio 0–1' },
  { id: 'edges.density', label: 'Kepadatan tepi', unit: 'fraksi piksel' },
  { id: 'lbp.uniform-fraction', label: 'Pola tekstur seragam', unit: 'fraksi pola' },
  { id: 'residual.stddev', label: 'Simpangan residu', unit: 'luminans ternormalisasi' },
  { id: 'residual-correlation.horizontal-1', label: 'Korelasi residu horizontal', unit: 'koefisien Pearson' },
] as const;

export const EVIDENCE_GROUPS = [
  { id: 'frequency', label: 'Frekuensi', first: 0, note: 'Pola berulang, resize, dan kompresi memengaruhi spektrum.' },
  { id: 'structure', label: 'Tepi dan tekstur', first: 2, note: 'Ilustrasi, komposisi, dan ketajaman memengaruhi tepi serta tekstur.' },
  { id: 'residual', label: 'Residu gambar', first: 4, note: 'Residu juga menangkap detail, blur, dan kompresi.' },
] as const;

export const EVIDENCE_SCHEMA = 'life-overview-v1' as const;
export type QualityReason = 'small-overview' | 'low-opaque-coverage' | 'dimension-conflict' | 'missing-features';
export interface EvidenceSignal {
  readonly label: string;
  readonly unit: string;
  readonly value: number | null;
  readonly samples: number;
}
export interface OriginEvidence {
  readonly schema: typeof EVIDENCE_SCHEMA;
  readonly groups: readonly {
    readonly id: typeof EVIDENCE_GROUPS[number]['id'];
    readonly label: string;
    readonly note: string;
    readonly signals: readonly EvidenceSignal[];
  }[];
  readonly opaqueCoverage: number;
  readonly quality: readonly QualityReason[];
  /** Six scalars in schema order, present only when all quality gates pass. */
  readonly vector: readonly number[] | null;
}

export function collectEvidence(report: LifeReport): OriginEvidence {
  const overview = report.analysisCoverage.scales.find(scale => scale.id === 'overview');
  const opaqueCoverage = report.analysisCoverage.opaquePixels / report.analysisCoverage.totalPixels;
  const features = new Map(report.features.filter(f => f.scale === 'overview').map(f => [f.id, f]));
  const signals = SCALARS.map(({ id, label, unit }) => {
    const feature = features.get(id);
    const value = feature?.status === 'valid' && feature.algorithmVersion === '1' &&
      typeof feature.value === 'number' && Number.isFinite(feature.value) && feature.sampleCount >= 256
      ? feature.value : null;
    return { label, unit, value, samples: feature?.sampleCount ?? 0 };
  });

  const quality: QualityReason[] = [];
  if (!overview || Math.min(overview.width, overview.height) < 32) quality.push('small-overview');
  if (!Number.isFinite(opaqueCoverage) || opaqueCoverage < 0.8 ||
      (overview && overview.fullyOpaqueSamples / (overview.width * overview.height) < 0.8)) {
    quality.push('low-opaque-coverage');
  }
  const { width, height } = report.image;
  const dims = report.metadata.dimensions;
  const orientation = report.metadata.exif.orientation ?? 1;
  const expectedTranspose = orientation >= 5 && orientation <= 8;
  if (dims && !(dims.width === width && dims.height === height) &&
      !(expectedTranspose && dims.width === height && dims.height === width)) {
    quality.push('dimension-conflict');
  }
  const vector = signals.flatMap(signal => signal.value === null ? [] : [signal.value]);
  if (vector.length !== SCALARS.length) quality.push('missing-features');
  return {
    schema: EVIDENCE_SCHEMA,
    groups: EVIDENCE_GROUPS.map(({ id, label, note, first }) => ({
      id, label, note, signals: signals.slice(first, first + 2),
    })),
    opaqueCoverage, quality, vector: quality.length ? null : vector,
  };
}
