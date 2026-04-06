// TaxIntel Backend Types

// ============================================================
// Database Entities
// ============================================================

export interface County {
  county_code: string;
  county_name: string;
  state: string;
  sale_model: 'online_auction' | 'in_person';
  redemption_rules_json: RedemptionRules;
  bidder_requirements_json: BidderRequirements;
  metadata_json: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface RedemptionRules {
  period_months: number;
  penalty_rate: number;
  penalty_type: 'flat' | 'graduated';
  description: string;
  statute_reference?: string;
}

export interface BidderRequirements {
  registration_required: boolean;
  deposit_required: boolean;
  deposit_amount?: number;
  payment_methods: string[];
  tax_clearance_required: boolean;
  description: string;
}

export interface Auction {
  auction_event_id: string;
  county_code: string;
  auction_date: string; // ISO date
  auction_type: 'monthly' | 'special';
  source_url: string | null;
  status: 'upcoming' | 'active' | 'completed' | 'cancelled';
  metadata_json: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface ListingRaw {
  listing_raw_id: string;
  auction_event_id: string | null;
  county_code: string;
  source_url: string | null;
  raw_text: string | null;
  raw_html: string | null;
  document_type: 'auction_list' | 'notice' | 'supplement' | null;
  extracted_fields_json: Record<string, unknown>;
  extraction_confidence: number | null;
  ingested_at: Date;
  processed_at: Date | null;
  status: 'pending' | 'processed' | 'failed' | 'skipped';
}

export interface ListingNormalized {
  listing_id: string;
  listing_raw_id: string | null;
  county_code: string;
  auction_event_id: string | null;
  parcel_id: string | null;
  property_address: string | null;
  city: string | null;
  zip_code: string | null;
  property_type: 'residential' | 'commercial' | 'land' | 'unknown' | null;
  legal_description: string | null;
  minimum_bid: number | null;
  assessed_value: number | null;
  total_due: number | null;
  sale_date: string | null;
  status: 'active' | 'sold' | 'withdrawn' | 'struck_off';
  confidence_score: number;
  confidence_factors: ConfidenceFactors;
  owner_name: string | null;
  years_delinquent: number | null;
  metadata_json: Record<string, unknown>;
  published: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface ConfidenceFactors {
  source_authority: number;   // 0-1: how trusted the source is
  completeness: number;       // 0-1: how many fields populated
  parser_certainty: number;   // 0-1: extraction confidence
  dedupe_certainty: number;   // 0-1: dedup match certainty
  freshness: number;          // 0-1: how recent the data is
}

export interface LegalProfile {
  id: number;
  county_code: string;
  redemption_summary: string | null;
  title_risk_summary: string | null;
  redemption_period_months: number | null;
  penalty_rate: number | null;
  key_statutes: KeyStatute[];
  process_notes: string | null;
  updated_at: Date;
}

export interface KeyStatute {
  code: string;
  title: string;
  summary: string;
  url?: string;
}

export interface RiskFlag {
  id: number;
  listing_id: string;
  flag_type: 'environmental' | 'title' | 'structural' | 'legal' | 'financial' | 'data_quality';
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string | null;
  source: string | null;
  created_at: Date;
}

// ============================================================
// Pipeline Types
// ============================================================

export interface PipelineRun {
  run_id: string;
  county_code: string;
  started_at: Date;
  completed_at: Date | null;
  status: 'running' | 'completed' | 'failed' | 'partial';
  stats_json: PipelineStats;
  error_message: string | null;
}

export interface PipelineStats {
  listings_fetched: number;
  listings_extracted: number;
  listings_normalized: number;
  listings_published: number;
  listings_skipped: number;
  errors: number;
  duration_ms: number;
}

export type PipelineEventType =
  | 'source_changed'
  | 'fetched'
  | 'classified'
  | 'extracted'
  | 'mapped'
  | 'deduped'
  | 'risk_flagged'
  | 'qa_passed'
  | 'published';

export type AgentName =
  | 'source_monitor'
  | 'fetch'
  | 'document_classifier'
  | 'field_extraction'
  | 'canonical_mapping'
  | 'deduplication'
  | 'legal_profile'
  | 'risk_flagging'
  | 'qa_review'
  | 'api_projection';

export interface PipelineEvent {
  event_id: string;
  run_id: string;
  event_type: PipelineEventType;
  agent_name: AgentName;
  payload_json: Record<string, unknown>;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  created_at: Date;
  processed_at: Date | null;
}

// ============================================================
// Agent Interfaces
// ============================================================

export interface AgentContext {
  runId: string;
  countyCode: string;
}

export interface AgentResult {
  success: boolean;
  eventsEmitted: string[];
  error?: string;
}

// ============================================================
// API Types
// ============================================================

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
  pagination?: {
    total: number;
    page: number;
    limit: number;
    has_more: boolean;
  };
}

export interface ListingsQuery {
  county_code?: string;
  auction_event_id?: string;
  status?: string;
  property_type?: string;
  min_bid_min?: number;
  min_bid_max?: number;
  sale_date_from?: string;
  sale_date_to?: string;
  min_confidence?: number;
  city?: string;
  zip_code?: string;
  sort_by?: 'sale_date' | 'minimum_bid' | 'confidence_score' | 'created_at';
  sort_order?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface AuctionsQuery {
  county_code?: string;
  status?: string;
  from_date?: string;
  to_date?: string;
  page?: number;
  limit?: number;
}
