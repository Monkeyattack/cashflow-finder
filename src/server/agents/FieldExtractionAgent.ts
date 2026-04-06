import { pool } from '../database';
import { BaseAgent } from './BaseAgent';
import type { PipelineEvent, AgentName, PipelineEventType } from '../../types';

/**
 * Field Extraction Agent
 * Parses raw HTML/text content and extracts individual listing fields.
 * Uses regex patterns tuned per county format.
 */
export class FieldExtractionAgent extends BaseAgent {
  readonly name: AgentName = 'field_extraction';
  readonly outputEvent: PipelineEventType = 'extracted';

  async process(event: PipelineEvent): Promise<void> {
    const { listing_raw_id, county_code, document_type } = event.payload_json as {
      listing_raw_id: string;
      county_code: string;
      document_type: string;
    };

    this.log(`Extracting fields from ${listing_raw_id} (${document_type})`);

    const { rows } = await pool.query(
      'SELECT raw_html, raw_text FROM listings_raw WHERE listing_raw_id = $1',
      [listing_raw_id]
    );

    if (rows.length === 0) return;

    const content = rows[0].raw_html || rows[0].raw_text || '';
    const listings = this.extractListings(content, county_code);

    if (listings.length === 0) {
      this.log(`No listings extracted from ${listing_raw_id}`);
      await pool.query(
        'UPDATE listings_raw SET status = $1 WHERE listing_raw_id = $2',
        ['skipped', listing_raw_id]
      );
      return;
    }

    // Store extracted fields and emit one event per listing
    const confidence = this.estimateConfidence(listings);
    await pool.query(
      `UPDATE listings_raw
       SET extracted_fields_json = $1, extraction_confidence = $2, status = 'processed', processed_at = NOW()
       WHERE listing_raw_id = $3`,
      [JSON.stringify({ listings, count: listings.length }), confidence, listing_raw_id]
    );

    for (const listing of listings) {
      await this.emit(event.run_id, {
        listing_raw_id,
        county_code,
        extracted: listing,
        extraction_confidence: confidence,
      });
    }
  }

  private extractListings(content: string, countyCode: string): ExtractedListing[] {
    // County-specific extraction patterns
    switch (countyCode) {
      case 'dallas':
        return this.extractDallas(content);
      case 'collin':
        return this.extractCollin(content);
      default:
        return this.extractGeneric(content);
    }
  }

  private extractDallas(content: string): ExtractedListing[] {
    const listings: ExtractedListing[] = [];

    // Dallas County format: typically table-based HTML with parcel, address, min bid
    // Pattern matches common tax sale listing table rows
    const rowPattern = /(?:cause\s*(?:no|#|number)[:\s]*([^\n<]+))?[\s\S]*?(?:(?:parcel|account|property\s*id)[:\s#]*([A-Z0-9\-]+))[\s\S]*?(?:(?:address|property)[:\s]*([^\n<]+))[\s\S]*?(?:(?:minimum\s*bid|opening\s*bid|amount)[:\s$]*\$?([\d,]+\.?\d*))/gi;

    let match;
    while ((match = rowPattern.exec(content)) !== null) {
      listings.push({
        cause_number: match[1]?.trim() || null,
        parcel_id: match[2]?.trim() || null,
        property_address: match[3]?.trim() || null,
        minimum_bid: this.parseCurrency(match[4]),
        county_code: 'dallas',
      });
    }

    // Fallback: try simpler address + bid extraction
    if (listings.length === 0) {
      const simplePattern = /(\d+\s+[A-Z][A-Za-z\s]+(?:St|Ave|Blvd|Dr|Rd|Ln|Way|Ct|Cir)[^,\n]*,?\s*(?:Dallas|Irving|Garland|Mesquite|Grand Prairie|Richardson)[^,\n]*(?:,\s*TX\s*\d{5})?)[^\n$]*?\$?([\d,]+\.?\d*)/gi;
      while ((match = simplePattern.exec(content)) !== null) {
        listings.push({
          cause_number: null,
          parcel_id: null,
          property_address: match[1]?.trim() || null,
          minimum_bid: this.parseCurrency(match[2]),
          county_code: 'dallas',
        });
      }
    }

    return listings;
  }

  private extractCollin(content: string): ExtractedListing[] {
    const listings: ExtractedListing[] = [];

    // Collin County format: often PDF-based, simpler text layout
    const rowPattern = /(?:(?:cause|case)\s*(?:no|#)?[:\s]*([^\n<]+))?[\s\S]*?(?:(?:parcel|account|property)[:\s#]*([A-Z0-9\-]+))[\s\S]*?(?:(?:address|location|property)[:\s]*([^\n<]+))[\s\S]*?(?:(?:minimum|opening|judgment)[:\s$]*\$?([\d,]+\.?\d*))/gi;

    let match;
    while ((match = rowPattern.exec(content)) !== null) {
      listings.push({
        cause_number: match[1]?.trim() || null,
        parcel_id: match[2]?.trim() || null,
        property_address: match[3]?.trim() || null,
        minimum_bid: this.parseCurrency(match[4]),
        county_code: 'collin',
      });
    }

    // Fallback: simpler pattern for Collin county addresses
    if (listings.length === 0) {
      const simplePattern = /(\d+\s+[A-Z][A-Za-z\s]+(?:St|Ave|Blvd|Dr|Rd|Ln|Way|Ct|Cir)[^,\n]*,?\s*(?:McKinney|Plano|Frisco|Allen|Anna|Celina|Princeton)[^,\n]*(?:,\s*TX\s*\d{5})?)[^\n$]*?\$?([\d,]+\.?\d*)/gi;
      while ((match = simplePattern.exec(content)) !== null) {
        listings.push({
          cause_number: null,
          parcel_id: null,
          property_address: match[1]?.trim() || null,
          minimum_bid: this.parseCurrency(match[2]),
          county_code: 'collin',
        });
      }
    }

    return listings;
  }

  private extractGeneric(content: string): ExtractedListing[] {
    const listings: ExtractedListing[] = [];
    const pattern = /(?:parcel|account|property\s*id)[:\s#]*([A-Z0-9\-]+)[\s\S]*?(?:address|property)[:\s]*([^\n<]+)[\s\S]*?\$?([\d,]+\.?\d*)/gi;

    let match;
    while ((match = pattern.exec(content)) !== null) {
      listings.push({
        cause_number: null,
        parcel_id: match[1]?.trim() || null,
        property_address: match[2]?.trim() || null,
        minimum_bid: this.parseCurrency(match[3]),
        county_code: 'unknown',
      });
    }

    return listings;
  }

  private parseCurrency(value: string | undefined): number | null {
    if (!value) return null;
    const cleaned = value.replace(/[,$\s]/g, '');
    const parsed = parseFloat(cleaned);
    return isNaN(parsed) ? null : parsed;
  }

  private estimateConfidence(listings: ExtractedListing[]): number {
    if (listings.length === 0) return 0;

    let totalScore = 0;
    for (const listing of listings) {
      let fieldCount = 0;
      if (listing.parcel_id) fieldCount++;
      if (listing.property_address) fieldCount++;
      if (listing.minimum_bid !== null) fieldCount++;
      if (listing.cause_number) fieldCount++;
      totalScore += fieldCount / 4;
    }

    return Math.round((totalScore / listings.length) * 1000) / 1000;
  }
}

interface ExtractedListing {
  cause_number: string | null;
  parcel_id: string | null;
  property_address: string | null;
  minimum_bid: number | null;
  county_code: string;
}
