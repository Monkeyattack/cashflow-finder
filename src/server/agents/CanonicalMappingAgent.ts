import { randomUUID } from 'crypto';
import { pool } from '../database';
import { BaseAgent } from './BaseAgent';
import { ConfidenceScorer } from '../services/confidenceScorer';
import type { PipelineEvent, AgentName, PipelineEventType } from '../../types';

/**
 * Canonical Mapping Agent
 * Maps extracted fields to the normalized schema (listings_normalized).
 */
export class CanonicalMappingAgent extends BaseAgent {
  readonly name: AgentName = 'canonical_mapping';
  readonly outputEvent: PipelineEventType = 'mapped';

  async process(event: PipelineEvent): Promise<void> {
    const { listing_raw_id, county_code, extracted, extraction_confidence } =
      event.payload_json as {
        listing_raw_id: string;
        county_code: string;
        extracted: {
          cause_number: string | null;
          parcel_id: string | null;
          property_address: string | null;
          minimum_bid: number | null;
        };
        extraction_confidence: number;
      };

    this.log(`Mapping extracted listing to canonical form`);

    const listingId = randomUUID();

    // Parse city from address
    const city = this.extractCity(extracted.property_address, county_code);
    const zipCode = this.extractZip(extracted.property_address);
    const propertyType = 'unknown'; // Would use a classifier in production

    // Calculate initial confidence
    const confidenceFactors = ConfidenceScorer.calculate({
      source_authority: county_code === 'dallas' || county_code === 'collin' ? 0.9 : 0.5,
      completeness: this.fieldCompleteness(extracted),
      parser_certainty: extraction_confidence,
      dedupe_certainty: 1.0, // Not deduped yet
      freshness: 1.0, // Just fetched
    });

    // Find the most recent upcoming auction for this county
    const auctionResult = await pool.query(
      `SELECT auction_event_id FROM auctions
       WHERE county_code = $1 AND status IN ('upcoming', 'active')
       ORDER BY auction_date ASC LIMIT 1`,
      [county_code]
    );
    const auctionEventId = auctionResult.rows[0]?.auction_event_id || null;

    // Insert normalized listing
    await pool.query(
      `INSERT INTO listings_normalized
        (listing_id, listing_raw_id, county_code, auction_event_id,
         parcel_id, property_address, city, zip_code, property_type,
         minimum_bid, status, confidence_score, confidence_factors, published)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'active', $11, $12, false)
       ON CONFLICT (county_code, parcel_id, auction_event_id) DO UPDATE SET
         property_address = EXCLUDED.property_address,
         minimum_bid = EXCLUDED.minimum_bid,
         confidence_score = EXCLUDED.confidence_score,
         confidence_factors = EXCLUDED.confidence_factors,
         updated_at = NOW()
       RETURNING listing_id`,
      [
        listingId,
        listing_raw_id,
        county_code,
        auctionEventId,
        extracted.parcel_id,
        extracted.property_address,
        city,
        zipCode,
        propertyType,
        extracted.minimum_bid,
        confidenceFactors.composite,
        JSON.stringify(confidenceFactors.factors),
      ]
    );

    const resolvedId = (
      await pool.query(
        `SELECT listing_id FROM listings_normalized
         WHERE county_code = $1 AND parcel_id = $2 AND auction_event_id IS NOT DISTINCT FROM $3`,
        [county_code, extracted.parcel_id, auctionEventId]
      )
    ).rows[0]?.listing_id || listingId;

    await this.emit(event.run_id, {
      listing_id: resolvedId,
      listing_raw_id,
      county_code,
      parcel_id: extracted.parcel_id,
      confidence_score: confidenceFactors.composite,
    });
  }

  private extractCity(address: string | null, countyCode: string): string | null {
    if (!address) return null;

    const dallasAreas = ['Dallas', 'Irving', 'Garland', 'Mesquite', 'Grand Prairie', 'Richardson', 'Cedar Hill', 'DeSoto', 'Duncanville', 'Lancaster'];
    const collinAreas = ['McKinney', 'Plano', 'Frisco', 'Allen', 'Anna', 'Celina', 'Princeton', 'Prosper', 'Wylie', 'Murphy', 'Sachse'];

    const cities = countyCode === 'dallas' ? dallasAreas : countyCode === 'collin' ? collinAreas : [];

    for (const city of cities) {
      if (address.toLowerCase().includes(city.toLowerCase())) {
        return city;
      }
    }
    return null;
  }

  private extractZip(address: string | null): string | null {
    if (!address) return null;
    const match = address.match(/\b(\d{5})(?:-\d{4})?\b/);
    return match ? match[1] : null;
  }

  private fieldCompleteness(extracted: Record<string, unknown>): number {
    const fields = ['parcel_id', 'property_address', 'minimum_bid', 'cause_number'];
    let filled = 0;
    for (const f of fields) {
      if (extracted[f] !== null && extracted[f] !== undefined) filled++;
    }
    return filled / fields.length;
  }
}
