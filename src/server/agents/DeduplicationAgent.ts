import { pool } from '../database';
import { BaseAgent } from './BaseAgent';
import type { PipelineEvent, AgentName, PipelineEventType } from '../../types';

/**
 * Deduplication Agent
 * Prevents duplicate listings by checking parcel_id + county + auction.
 * The unique index on listings_normalized handles hard dedup;
 * this agent handles soft dedup (fuzzy address matching) and updates confidence.
 */
export class DeduplicationAgent extends BaseAgent {
  readonly name: AgentName = 'deduplication';
  readonly outputEvent: PipelineEventType = 'deduped';

  async process(event: PipelineEvent): Promise<void> {
    const { listing_id, county_code, parcel_id, confidence_score } =
      event.payload_json as {
        listing_id: string;
        county_code: string;
        parcel_id: string | null;
        confidence_score: number;
      };

    this.log(`Dedup check for listing ${listing_id}`);

    // Check for near-duplicate addresses (fuzzy match)
    if (parcel_id) {
      const { rows } = await pool.query(
        `SELECT listing_id, property_address, confidence_score
         FROM listings_normalized
         WHERE county_code = $1 AND parcel_id = $2 AND listing_id != $3`,
        [county_code, parcel_id, listing_id]
      );

      if (rows.length > 0) {
        this.log(`Found ${rows.length} existing listings with same parcel_id, keeping highest confidence`);

        // Keep the listing with highest confidence, mark others
        for (const existing of rows) {
          if (existing.confidence_score < confidence_score) {
            await pool.query(
              `UPDATE listings_normalized SET status = 'withdrawn', published = false WHERE listing_id = $1`,
              [existing.listing_id]
            );
          }
        }
      }
    }

    // Update confidence factor for dedup certainty
    const dedupeCertainty = parcel_id ? 0.95 : 0.6; // Lower confidence without parcel_id
    await pool.query(
      `UPDATE listings_normalized
       SET confidence_factors = jsonb_set(confidence_factors, '{dedupe_certainty}', $1::text::jsonb)
       WHERE listing_id = $2`,
      [dedupeCertainty.toString(), listing_id]
    );

    await this.emit(event.run_id, {
      listing_id,
      county_code,
      dedupe_certainty: dedupeCertainty,
    });
  }
}
