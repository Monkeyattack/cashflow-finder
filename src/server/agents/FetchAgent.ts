import { randomUUID } from 'crypto';
import { pool } from '../database';
import { BaseAgent } from './BaseAgent';
import type { PipelineEvent, AgentName, PipelineEventType } from '../../types';

/**
 * Fetch Agent
 * Downloads HTML/PDF content from the source URL and stores it as a raw listing.
 */
export class FetchAgent extends BaseAgent {
  readonly name: AgentName = 'fetch';
  readonly outputEvent: PipelineEventType = 'fetched';

  async process(event: PipelineEvent): Promise<void> {
    const { county_code, source_url } = event.payload_json as {
      county_code: string;
      source_url: string;
    };

    this.log(`Fetching content from ${source_url}`);

    try {
      // Fetch the content
      const response = await fetch(source_url, {
        headers: {
          'User-Agent': 'TaxIntel/1.0 (tax-sale-research)',
        },
        signal: AbortSignal.timeout(30_000),
      });

      if (!response.ok) {
        this.error(`HTTP ${response.status} for ${source_url}`);
        return;
      }

      const contentType = response.headers.get('content-type') || '';
      const isHtml = contentType.includes('html');
      const body = await response.text();

      // Store raw content
      const rawId = randomUUID();
      await pool.query(
        `INSERT INTO listings_raw (listing_raw_id, county_code, source_url, raw_html, raw_text, status)
         VALUES ($1, $2, $3, $4, $5, 'pending')`,
        [rawId, county_code, source_url, isHtml ? body : null, isHtml ? null : body]
      );

      await this.emit(event.run_id, {
        county_code,
        source_url,
        listing_raw_id: rawId,
        content_type: contentType,
        content_length: body.length,
      });
    } catch (err) {
      this.error(`Failed to fetch ${source_url}`, err);
    }
  }
}
