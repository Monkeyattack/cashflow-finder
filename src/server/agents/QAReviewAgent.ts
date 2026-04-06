import { pool } from '../database';
import { BaseAgent } from './BaseAgent';
import type { PipelineEvent, AgentName, PipelineEventType } from '../../types';

/**
 * QA Review Agent
 * Decides whether a listing should be published or held for manual review.
 * Publishes listings that meet minimum quality thresholds.
 */
export class QAReviewAgent extends BaseAgent {
  readonly name: AgentName = 'qa_review';
  readonly outputEvent: PipelineEventType = 'qa_passed';

  // Minimum thresholds for auto-publish
  private static readonly MIN_CONFIDENCE = 0.5;
  private static readonly MAX_CRITICAL_FLAGS = 0;
  private static readonly MAX_HIGH_FLAGS = 1;

  async process(event: PipelineEvent): Promise<void> {
    const { listing_id, county_code, flags_added, highest_severity } =
      event.payload_json as {
        listing_id: string;
        county_code: string;
        flags_added: number;
        highest_severity: string;
      };

    this.log(`QA review for listing ${listing_id}`);

    // Get the listing and its risk flags
    const { rows: listings } = await pool.query(
      'SELECT * FROM listings_normalized WHERE listing_id = $1',
      [listing_id]
    );

    if (listings.length === 0) return;

    const listing = listings[0];

    const { rows: flags } = await pool.query(
      'SELECT severity, COUNT(*) as count FROM risk_flags WHERE listing_id = $1 GROUP BY severity',
      [listing_id]
    );

    const flagCounts: Record<string, number> = {};
    for (const row of flags) {
      flagCounts[row.severity] = parseInt(row.count);
    }

    // Decision logic
    const criticalCount = flagCounts['critical'] || 0;
    const highCount = flagCounts['high'] || 0;
    const confidence = parseFloat(listing.confidence_score);

    const shouldPublish =
      confidence >= QAReviewAgent.MIN_CONFIDENCE &&
      criticalCount <= QAReviewAgent.MAX_CRITICAL_FLAGS &&
      highCount <= QAReviewAgent.MAX_HIGH_FLAGS;

    if (shouldPublish) {
      await pool.query(
        'UPDATE listings_normalized SET published = true WHERE listing_id = $1',
        [listing_id]
      );

      this.log(`Published listing ${listing_id} (confidence: ${confidence})`);

      await this.emit(event.run_id, {
        listing_id,
        county_code,
        decision: 'published',
        confidence,
        flag_counts: flagCounts,
      });
    } else {
      this.log(
        `Held listing ${listing_id} for review (confidence: ${confidence}, critical: ${criticalCount}, high: ${highCount})`
      );

      // Don't emit qa_passed - listing stays unpublished for manual review
    }
  }
}
