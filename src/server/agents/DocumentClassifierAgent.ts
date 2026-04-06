import { pool } from '../database';
import { BaseAgent } from './BaseAgent';
import type { PipelineEvent, AgentName, PipelineEventType } from '../../types';

/**
 * Document Classifier Agent
 * Classifies the fetched document type: auction_list, notice, supplement, etc.
 */
export class DocumentClassifierAgent extends BaseAgent {
  readonly name: AgentName = 'document_classifier';
  readonly outputEvent: PipelineEventType = 'classified';

  async process(event: PipelineEvent): Promise<void> {
    const { listing_raw_id, county_code } = event.payload_json as {
      listing_raw_id: string;
      county_code: string;
    };

    this.log(`Classifying document ${listing_raw_id}`);

    // Get raw content
    const { rows } = await pool.query(
      'SELECT raw_html, raw_text, source_url FROM listings_raw WHERE listing_raw_id = $1',
      [listing_raw_id]
    );

    if (rows.length === 0) {
      this.error(`Raw listing not found: ${listing_raw_id}`);
      return;
    }

    const raw = rows[0];
    const content = (raw.raw_html || raw.raw_text || '').toLowerCase();

    // Simple keyword-based classification for V1
    let documentType = 'auction_list';
    if (content.includes('supplement') || content.includes('addendum')) {
      documentType = 'supplement';
    } else if (content.includes('notice of sale') || content.includes('public notice')) {
      documentType = 'notice';
    }

    // Update the raw record with classification
    await pool.query(
      'UPDATE listings_raw SET document_type = $1 WHERE listing_raw_id = $2',
      [documentType, listing_raw_id]
    );

    await this.emit(event.run_id, {
      listing_raw_id,
      county_code,
      document_type: documentType,
    });
  }
}
