export type ImageFormat = 'jpeg' | 'png' | 'webp' | 'unknown';

export interface ImageInput {
  readonly width: number;
  readonly height: number;
  /** Borrowed straight-alpha sRGB RGBA8. Keep stable until analysis settles. */
  readonly rgba: Uint8Array | Uint8ClampedArray;
  readonly originalBytes?: Uint8Array;
  readonly file?: { readonly mimeType?: string; readonly byteLength?: number };
}

export interface AnalysisOptions {
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: AnalysisProgress) => void;
  /** An optional lower limit on borrowed bytes plus the bounded working set. */
  readonly memoryLimitBytes?: number;
}

export interface AnalysisProgress {
  readonly stage: 'validate' | 'color' | 'metadata' | 'features' | 'complete';
  readonly completed: number;
  readonly total: number;
}

export type ErrorCode = 'INVALID_DIMENSIONS' | 'INVALID_PIXELS' | 'INVALID_FILE' | 'RESOURCE_LIMIT' | 'ABORTED';

export class LifeError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'LifeError';
    this.code = code;
  }
}

export interface AnalysisScale {
  readonly id: string;
  readonly method: 'full-resolution' | 'box-average' | 'native-patch';
  readonly source: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly width: number;
  readonly height: number;
  readonly fullyOpaqueSamples: number;
  readonly scaleX: number;
  readonly scaleY: number;
}

interface FeatureBase {
  readonly id: string;
  readonly algorithmVersion: '1';
  readonly scale: string;
  readonly unit: string;
  readonly sampleCount: number;
  readonly limitations: readonly string[];
}

export type UnavailableReason = 'no-samples' | 'insufficient-size' | 'zero-variance' | 'masked-region' | 'resampled-grid' | 'empty-band';

export type Feature =
  | (FeatureBase & { readonly status: 'valid'; readonly value: number | readonly number[] })
  | (FeatureBase & { readonly status: 'unavailable'; readonly reason: UnavailableReason });

export type MetadataState = 'available' | 'absent' | 'malformed' | 'unverified';

export interface MetadataReport {
  readonly state: MetadataState;
  readonly format: ImageFormat;
  readonly dimensions?: { readonly width: number; readonly height: number };
  readonly png?: { readonly bitDepth: number; readonly colorType: number; readonly interlaced: boolean };
  readonly webp?: { readonly encoding: 'lossy' | 'lossless' | 'animated' | 'unknown'; readonly extended: boolean };
  readonly exif: { readonly state: MetadataState; readonly orientation?: number };
  readonly software: readonly { readonly source: 'exif' | 'png-text' | 'xmp'; readonly value: string }[];
  readonly text: { readonly state: MetadataState; readonly keywords: readonly string[] };
  readonly xmp: MetadataState;
  readonly provenance: {
    readonly state: 'absent' | 'unverified';
    readonly carriers: readonly ('png-caBX' | 'jpeg-app11-jumbf' | 'webp-C2PA')[];
  };
  readonly jpeg?: {
    readonly precision: number;
    readonly frameMarker: number;
    readonly sampling: readonly { readonly id: number; readonly horizontal: number; readonly vertical: number; readonly quantizationTable: number }[];
    readonly quantizationTables: readonly { readonly id: number; readonly precision: 8 | 16; readonly zigzag: readonly number[] }[];
    readonly appMarkers: readonly number[];
    readonly coefficientSource: 'not-decoded';
  };
  readonly issues: readonly string[];
}

export interface LifeReport {
  readonly engine: 'LIFE';
  readonly engineVersion: '0.1.0';
  readonly phase: 1;
  readonly classification: 'not_evaluated';
  readonly image: { readonly width: number; readonly height: number; readonly format: ImageFormat };
  readonly features: readonly Feature[];
  readonly metadata: MetadataReport;
  readonly warnings: readonly string[];
  readonly analysisCoverage: {
    readonly totalPixels: number;
    readonly opaquePixels: number;
    readonly partiallyTransparentPixels: number;
    readonly transparentPixels: number;
    readonly alphaWeightedPixels: number;
    readonly scales: readonly AnalysisScale[];
  };
  readonly performance: {
    readonly totalMs: number;
    readonly moduleMs: Readonly<Record<string, number>>;
    readonly estimatedResidentBytes: number;
  };
}
