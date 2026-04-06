import { pool } from '../database';
import { BaseAgent } from './BaseAgent';
import type { PipelineEvent, AgentName, PipelineEventType } from '../../types';

/**
 * Risk Flagging Agent
 * Adds risk indicators to normalized listings based on data quality and known patterns.
 */
export class RiskFlaggingAgent extends BaseAgent {
  readonly name: AgentName = 'risk_flagging';
  readonly outputEvent: PipelineEventType = 'risk_flagged';

  async process(event: PipelineEvent): Promise<void> {
    const { listing_id, county_code } = event.payload_json as {
      listing_id: string;
      county_code: string;
    };

    this.log(`Flagging risks for listing ${listing_id}`);

    // Get the normalized listing
    const { rows } = await pool.query(
      'SELECT * FROM listings_normalized WHERE listing_id = $1',
      [listing_id]
    );

    if (rows.length === 0) return;

    const listing = rows[0];
    const flags: RiskFlagInput[] = [];

    // Data quality flags
    if (!listing.parcel_id) {
      flags.push({
        flag_type: 'data_quality',
        severity: 'medium',
        description: 'Missing parcel ID - unable to verify property identity',
        source: 'data_quality_check',
      });
    }

    if (!listing.property_address) {
      flags.push({
        flag_type: 'data_quality',
        severity: 'high',
        description: 'Missing property address',
        source: 'data_quality_check',
      });
    }

    if (listing.minimum_bid === null) {
      flags.push({
        flag_type: 'data_quality',
        severity: 'medium',
        description: 'Missing minimum bid amount',
        source: 'data_quality_check',
      });
    }

    // Financial flags
    if (listing.minimum_bid !== null && listing.assessed_value !== null) {
      const ratio = listing.minimum_bid / listing.assessed_value;
      if (ratio > 0.8) {
        flags.push({
          flag_type: 'financial',
          severity: 'medium',
          description: `Minimum bid is ${Math.round(ratio * 100)}% of assessed value - limited upside`,
          source: 'financial_analysis',
        });
      }
    }

    if (listing.minimum_bid !== null && listing.minimum_bid < 500) {
      flags.push({
        flag_type: 'financial',
        severity: 'low',
        description: 'Very low minimum bid may indicate land-only or highly distressed property',
        source: 'financial_analysis',
      });
    }

    // Legal flags based on county
    if (listing.years_delinquent !== null && listing.years_delinquent >= 5) {
      flags.push({
        flag_type: 'legal',
        severity: 'medium',
        description: `${listing.years_delinquent} years delinquent - potential title complexity`,
        source: 'legal_analysis',
      });
    }

    // Title risk flag for properties without legal description
    if (!listing.legal_description) {
      flags.push({
        flag_type: 'title',
        severity: 'low',
        description: 'No legal description available - recommend independent title search',
        source: 'title_analysis',
      });
    }

    // Insert all flags
    for (const flag of flags) {
      await pool.query(
        `INSERT INTO risk_flags (listing_id, flag_type, severity, description, source)
         VALUES ($1, $2, $3, $4, $5)`,
        [listing_id, flag.flag_type, flag.severity, flag.description, flag.source]
      );
    }

    await this.emit(event.run_id, {
      listing_id,
      county_code,
      flags_added: flags.length,
      highest_severity: this.getHighestSeverity(flags),
    });
  }

  private getHighestSeverity(flags: RiskFlagInput[]): string {
    const order = ['critical', 'high', 'medium', 'low'];
    for (const level of order) {
      if (flags.some((f) => f.severity === level)) return level;
    }
    return 'none';
  }
}

interface RiskFlagInput {
  flag_type: string;
  severity: string;
  description: string;
  source: string;
}
