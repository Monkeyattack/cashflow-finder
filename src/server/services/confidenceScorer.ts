import type { ConfidenceFactors } from '../../types';

/**
 * Confidence Scoring System
 * Computes a composite confidence score from weighted factors.
 */

const WEIGHTS = {
  source_authority: 0.25,
  completeness: 0.25,
  parser_certainty: 0.20,
  dedupe_certainty: 0.15,
  freshness: 0.15,
};

export interface ConfidenceResult {
  composite: number;
  factors: ConfidenceFactors;
}

export class ConfidenceScorer {
  /**
   * Calculate composite confidence from individual factors (each 0-1).
   */
  static calculate(factors: ConfidenceFactors): ConfidenceResult {
    const composite =
      factors.source_authority * WEIGHTS.source_authority +
      factors.completeness * WEIGHTS.completeness +
      factors.parser_certainty * WEIGHTS.parser_certainty +
      factors.dedupe_certainty * WEIGHTS.dedupe_certainty +
      factors.freshness * WEIGHTS.freshness;

    return {
      composite: Math.round(composite * 1000) / 1000,
      factors,
    };
  }

  /**
   * Recalculate composite from stored factors, applying freshness decay.
   */
  static recalculateWithDecay(
    factors: ConfidenceFactors,
    dataAgeHours: number
  ): ConfidenceResult {
    // Freshness decays over 7 days (168 hours)
    const freshness = Math.max(0, 1 - dataAgeHours / 168);

    return ConfidenceScorer.calculate({
      ...factors,
      freshness,
    });
  }
}
