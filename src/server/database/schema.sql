-- TaxIntel Backend Schema
-- Tax sale listings intelligence for Dallas + Collin counties

-- ============================================================
-- COUNTIES
-- ============================================================
CREATE TABLE counties (
  county_code    VARCHAR(10) PRIMARY KEY,
  county_name    VARCHAR(100) NOT NULL,
  state          VARCHAR(2) NOT NULL DEFAULT 'TX',
  sale_model     VARCHAR(50) NOT NULL,
  redemption_rules_json  JSONB NOT NULL DEFAULT '{}',
  bidder_requirements_json JSONB NOT NULL DEFAULT '{}',
  metadata_json  JSONB NOT NULL DEFAULT '{}',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- AUCTIONS
-- ============================================================
CREATE TABLE auctions (
  auction_event_id  VARCHAR(64) PRIMARY KEY,
  county_code       VARCHAR(10) NOT NULL REFERENCES counties(county_code),
  auction_date      DATE NOT NULL,
  auction_type      VARCHAR(50),
  source_url        TEXT,
  status            VARCHAR(20) NOT NULL DEFAULT 'upcoming',
  metadata_json     JSONB NOT NULL DEFAULT '{}',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_auctions_county ON auctions(county_code);
CREATE INDEX idx_auctions_date ON auctions(auction_date);
CREATE INDEX idx_auctions_status ON auctions(status);

-- ============================================================
-- LISTINGS_RAW
-- ============================================================
CREATE TABLE listings_raw (
  listing_raw_id       VARCHAR(64) PRIMARY KEY,
  auction_event_id     VARCHAR(64) REFERENCES auctions(auction_event_id),
  county_code          VARCHAR(10) NOT NULL REFERENCES counties(county_code),
  source_url           TEXT,
  raw_text             TEXT,
  raw_html             TEXT,
  document_type        VARCHAR(50),
  extracted_fields_json JSONB NOT NULL DEFAULT '{}',
  extraction_confidence NUMERIC(4,3),
  ingested_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at         TIMESTAMPTZ,
  status               VARCHAR(20) NOT NULL DEFAULT 'pending'
);

CREATE INDEX idx_listings_raw_county ON listings_raw(county_code);
CREATE INDEX idx_listings_raw_status ON listings_raw(status);
CREATE INDEX idx_listings_raw_auction ON listings_raw(auction_event_id);

-- ============================================================
-- LISTINGS_NORMALIZED
-- ============================================================
CREATE TABLE listings_normalized (
  listing_id           VARCHAR(64) PRIMARY KEY,
  listing_raw_id       VARCHAR(64) REFERENCES listings_raw(listing_raw_id),
  county_code          VARCHAR(10) NOT NULL REFERENCES counties(county_code),
  auction_event_id     VARCHAR(64) REFERENCES auctions(auction_event_id),
  parcel_id            VARCHAR(100),
  property_address     TEXT,
  city                 VARCHAR(100),
  zip_code             VARCHAR(10),
  property_type        VARCHAR(50),
  legal_description    TEXT,
  minimum_bid          NUMERIC(12,2),
  assessed_value       NUMERIC(12,2),
  total_due            NUMERIC(12,2),
  sale_date            DATE,
  status               VARCHAR(20) NOT NULL DEFAULT 'active',
  confidence_score     NUMERIC(4,3) NOT NULL DEFAULT 0.000,
  confidence_factors   JSONB NOT NULL DEFAULT '{}',
  owner_name           TEXT,
  years_delinquent     INTEGER,
  metadata_json        JSONB NOT NULL DEFAULT '{}',
  published            BOOLEAN NOT NULL DEFAULT FALSE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_listings_norm_county ON listings_normalized(county_code);
CREATE INDEX idx_listings_norm_parcel ON listings_normalized(parcel_id);
CREATE INDEX idx_listings_norm_sale_date ON listings_normalized(sale_date);
CREATE INDEX idx_listings_norm_status ON listings_normalized(status);
CREATE INDEX idx_listings_norm_published ON listings_normalized(published);
CREATE INDEX idx_listings_norm_confidence ON listings_normalized(confidence_score);
CREATE UNIQUE INDEX idx_listings_norm_dedup ON listings_normalized(county_code, parcel_id, auction_event_id);

-- ============================================================
-- LEGAL_PROFILES
-- ============================================================
CREATE TABLE legal_profiles (
  id                   SERIAL PRIMARY KEY,
  county_code          VARCHAR(10) NOT NULL REFERENCES counties(county_code),
  redemption_summary   TEXT,
  title_risk_summary   TEXT,
  redemption_period_months INTEGER,
  penalty_rate         NUMERIC(5,3),
  key_statutes         JSONB NOT NULL DEFAULT '[]',
  process_notes        TEXT,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_legal_profiles_county ON legal_profiles(county_code);

-- ============================================================
-- RISK_FLAGS
-- ============================================================
CREATE TABLE risk_flags (
  id            SERIAL PRIMARY KEY,
  listing_id    VARCHAR(64) NOT NULL REFERENCES listings_normalized(listing_id) ON DELETE CASCADE,
  flag_type     VARCHAR(50) NOT NULL,
  severity      VARCHAR(10) NOT NULL,
  description   TEXT,
  source        VARCHAR(100),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_risk_flags_listing ON risk_flags(listing_id);
CREATE INDEX idx_risk_flags_severity ON risk_flags(severity);

-- ============================================================
-- PIPELINE_RUNS
-- ============================================================
CREATE TABLE pipeline_runs (
  run_id          VARCHAR(64) PRIMARY KEY,
  county_code     VARCHAR(10) NOT NULL REFERENCES counties(county_code),
  started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at    TIMESTAMPTZ,
  status          VARCHAR(20) NOT NULL DEFAULT 'running',
  stats_json      JSONB NOT NULL DEFAULT '{}',
  error_message   TEXT
);

CREATE INDEX idx_pipeline_runs_county ON pipeline_runs(county_code);
CREATE INDEX idx_pipeline_runs_status ON pipeline_runs(status);

-- ============================================================
-- PIPELINE_EVENTS
-- ============================================================
CREATE TABLE pipeline_events (
  event_id        VARCHAR(64) PRIMARY KEY,
  run_id          VARCHAR(64) REFERENCES pipeline_runs(run_id),
  event_type      VARCHAR(50) NOT NULL,
  agent_name      VARCHAR(50) NOT NULL,
  payload_json    JSONB NOT NULL DEFAULT '{}',
  status          VARCHAR(20) NOT NULL DEFAULT 'pending',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at    TIMESTAMPTZ
);

CREATE INDEX idx_pipeline_events_run ON pipeline_events(run_id);
CREATE INDEX idx_pipeline_events_type ON pipeline_events(event_type);
CREATE INDEX idx_pipeline_events_status ON pipeline_events(status);

-- ============================================================
-- TRIGGERS
-- ============================================================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_counties_updated
  BEFORE UPDATE ON counties FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_auctions_updated
  BEFORE UPDATE ON auctions FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_listings_normalized_updated
  BEFORE UPDATE ON listings_normalized FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_legal_profiles_updated
  BEFORE UPDATE ON legal_profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at();
