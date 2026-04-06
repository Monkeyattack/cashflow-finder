# TaxIntel Backend

Tax sale listings intelligence backend for Dallas and Collin counties. Ingests, normalizes, and exposes tax sale listings with confidence scoring and risk analysis through an event-driven agent pipeline.

## Architecture

```
Source Monitor -> Fetch -> Classify -> Extract -> Map -> Deduplicate -> Risk Flag -> QA Review -> API
```

Event-driven pipeline with specialized agents. Each agent processes one step and emits an event for the next agent in the chain. Pipeline state is persisted to PostgreSQL for observability.

## Data Model

| Table | Purpose |
|-------|---------|
| `counties` | County profiles (sale model, redemption rules, bidder requirements) |
| `auctions` | Auction events per county |
| `listings_raw` | Raw fetched content before normalization |
| `listings_normalized` | Canonical, query-ready listing data |
| `legal_profiles` | County-level legal intelligence (statutes, redemption, title risk) |
| `risk_flags` | Per-listing risk indicators |
| `pipeline_runs` | Pipeline execution tracking |
| `pipeline_events` | Individual agent event log |

## API Endpoints

```
GET  /api/health                    - Service health check
GET  /api/counties                  - List all counties
GET  /api/counties/:code            - Get county details
GET  /api/counties/:code/legal      - Get county legal profile
GET  /api/listings                  - Search listings (filterable)
GET  /api/listings/:id              - Get listing with risk flags
GET  /api/auctions                  - List auctions (filterable)
GET  /api/auctions/:id              - Get auction with listing count
POST /api/pipeline/run              - Trigger pipeline for a county
GET  /api/pipeline/runs             - List pipeline runs
GET  /api/pipeline/runs/:id         - Get run details with events
```

### Listing Query Parameters

| Param | Type | Description |
|-------|------|-------------|
| `county_code` | string | Filter by county (dallas, collin) |
| `auction_event_id` | string | Filter by auction |
| `status` | string | active, sold, withdrawn, struck_off |
| `property_type` | string | residential, commercial, land, unknown |
| `min_bid_min` | number | Minimum bid floor |
| `min_bid_max` | number | Minimum bid ceiling |
| `sale_date_from` | date | Sale date range start |
| `sale_date_to` | date | Sale date range end |
| `min_confidence` | number | Minimum confidence score (0-1) |
| `city` | string | Filter by city (partial match) |
| `zip_code` | string | Filter by ZIP code |
| `sort_by` | string | sale_date, minimum_bid, confidence_score, created_at |
| `sort_order` | string | asc, desc |
| `page` | number | Page number (default: 1) |
| `limit` | number | Results per page (default: 25, max: 100) |

## Setup

### Prerequisites

- Node.js 18+
- PostgreSQL 13+

### Install

```bash
npm install
```

### Database

```bash
# Create database
createdb taxintel

# Run schema migration
npm run migrate

# Seed county data (also runs automatically on server start)
npm run seed
```

### Run

```bash
# Development
npm run dev

# Production
npm run build
npm start
```

### Run Pipeline

```bash
# Trigger pipeline via API
curl -X POST http://localhost:3000/api/pipeline/run \
  -H "Content-Type: application/json" \
  -d '{"county_code": "dallas"}'

# Or via CLI
npm run pipeline:dallas
npm run pipeline:collin
```

## County Details

### Dallas County
- **Sale model**: Online auction (RealAuction)
- **Schedule**: First Tuesday of each month
- **Payment**: Wire transfer within 24 hours
- **Redemption**: 6 months (25% penalty), 2 years for homestead/ag

### Collin County
- **Sale model**: In-person (McKinney courthouse)
- **Schedule**: First Tuesday of each month
- **Payment**: Cashier's check / money order same day
- **Requirement**: No-delinquent-tax certificate required
- **Redemption**: 6 months (25% penalty), 2 years for homestead/ag

## Confidence Scoring

Composite score (0-1) from weighted factors:

| Factor | Weight | Description |
|--------|--------|-------------|
| Source authority | 25% | Trust level of the data source |
| Completeness | 25% | Percentage of fields populated |
| Parser certainty | 20% | Extraction algorithm confidence |
| Dedup certainty | 15% | Deduplication match confidence |
| Freshness | 15% | Data recency (decays over 7 days) |

## Agents

| Agent | Input Event | Output Event | Purpose |
|-------|------------|--------------|---------|
| Source Monitor | (entry) | source_changed | Detects new source pages |
| Fetch | source_changed | fetched | Downloads content |
| Document Classifier | fetched | classified | Classifies document type |
| Field Extraction | classified | extracted | Parses listing fields |
| Canonical Mapping | extracted | mapped | Maps to normalized schema |
| Deduplication | mapped | deduped | Prevents duplicates |
| Risk Flagging | deduped | risk_flagged | Adds risk indicators |
| QA Review | risk_flagged | qa_passed | Publish/hold decision |

## Environment Variables

See `.env.example` for configuration.
