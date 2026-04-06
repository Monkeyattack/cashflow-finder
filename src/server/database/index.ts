import { Pool, PoolClient } from 'pg';

// PostgreSQL connection
export const pool = new Pool({
  host: process.env.DATABASE_HOST || 'localhost',
  port: parseInt(process.env.DATABASE_PORT || '5432'),
  database: process.env.DATABASE_NAME || 'taxintel',
  user: process.env.DATABASE_USER || 'postgres',
  password: process.env.DATABASE_PASSWORD || '',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

export async function testConnections(): Promise<boolean> {
  try {
    const client = await pool.connect();
    await client.query('SELECT NOW()');
    client.release();
    console.log('PostgreSQL connection successful');
    return true;
  } catch (error) {
    console.error('Database connection failed:', error);
    return false;
  }
}

export async function withTransaction<T>(
  callback: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// Reusable query fragments
export const queries = {
  // Counties
  getAllCounties: `SELECT * FROM counties ORDER BY county_name`,
  getCounty: `SELECT * FROM counties WHERE county_code = $1`,

  // Auctions
  getAuctionsByCounty: `
    SELECT * FROM auctions
    WHERE ($1::varchar IS NULL OR county_code = $1)
      AND ($2::varchar IS NULL OR status = $2)
      AND ($3::date IS NULL OR auction_date >= $3)
      AND ($4::date IS NULL OR auction_date <= $4)
    ORDER BY auction_date DESC
    LIMIT $5 OFFSET $6
  `,
  countAuctions: `
    SELECT COUNT(*) FROM auctions
    WHERE ($1::varchar IS NULL OR county_code = $1)
      AND ($2::varchar IS NULL OR status = $2)
      AND ($3::date IS NULL OR auction_date >= $3)
      AND ($4::date IS NULL OR auction_date <= $4)
  `,

  // Normalized listings
  searchListings: `
    SELECT ln.*,
      json_agg(json_build_object('id', rf.id, 'flag_type', rf.flag_type, 'severity', rf.severity, 'description', rf.description))
        FILTER (WHERE rf.id IS NOT NULL) AS risk_flags
    FROM listings_normalized ln
    LEFT JOIN risk_flags rf ON ln.listing_id = rf.listing_id
    WHERE ln.published = true
      AND ($1::varchar IS NULL OR ln.county_code = $1)
      AND ($2::varchar IS NULL OR ln.auction_event_id = $2)
      AND ($3::varchar IS NULL OR ln.status = $3)
      AND ($4::varchar IS NULL OR ln.property_type = $4)
      AND ($5::numeric IS NULL OR ln.minimum_bid >= $5)
      AND ($6::numeric IS NULL OR ln.minimum_bid <= $6)
      AND ($7::date IS NULL OR ln.sale_date >= $7)
      AND ($8::date IS NULL OR ln.sale_date <= $8)
      AND ($9::numeric IS NULL OR ln.confidence_score >= $9)
      AND ($10::varchar IS NULL OR ln.city ILIKE '%' || $10 || '%')
      AND ($11::varchar IS NULL OR ln.zip_code = $11)
    GROUP BY ln.listing_id
  `,
  countListings: `
    SELECT COUNT(*) FROM listings_normalized
    WHERE published = true
      AND ($1::varchar IS NULL OR county_code = $1)
      AND ($2::varchar IS NULL OR auction_event_id = $2)
      AND ($3::varchar IS NULL OR status = $3)
      AND ($4::varchar IS NULL OR property_type = $4)
      AND ($5::numeric IS NULL OR minimum_bid >= $5)
      AND ($6::numeric IS NULL OR minimum_bid <= $6)
      AND ($7::date IS NULL OR sale_date >= $7)
      AND ($8::date IS NULL OR sale_date <= $8)
      AND ($9::numeric IS NULL OR confidence_score >= $9)
      AND ($10::varchar IS NULL OR city ILIKE '%' || $10 || '%')
      AND ($11::varchar IS NULL OR zip_code = $11)
  `,
  getListing: `
    SELECT ln.*,
      json_agg(json_build_object('id', rf.id, 'flag_type', rf.flag_type, 'severity', rf.severity, 'description', rf.description))
        FILTER (WHERE rf.id IS NOT NULL) AS risk_flags
    FROM listings_normalized ln
    LEFT JOIN risk_flags rf ON ln.listing_id = rf.listing_id
    WHERE ln.listing_id = $1
    GROUP BY ln.listing_id
  `,

  // Legal profiles
  getLegalProfile: `SELECT * FROM legal_profiles WHERE county_code = $1`,

  // Pipeline
  createPipelineRun: `
    INSERT INTO pipeline_runs (run_id, county_code, status)
    VALUES ($1, $2, 'running')
    RETURNING *
  `,
  completePipelineRun: `
    UPDATE pipeline_runs
    SET status = $2, completed_at = NOW(), stats_json = $3, error_message = $4
    WHERE run_id = $1
    RETURNING *
  `,
  createPipelineEvent: `
    INSERT INTO pipeline_events (event_id, run_id, event_type, agent_name, payload_json, status)
    VALUES ($1, $2, $3, $4, $5, 'pending')
    RETURNING *
  `,
  getPendingEvents: `
    SELECT * FROM pipeline_events
    WHERE run_id = $1 AND event_type = $2 AND status = 'pending'
    ORDER BY created_at
  `,
  completeEvent: `
    UPDATE pipeline_events SET status = $2, processed_at = NOW() WHERE event_id = $1
  `,
};
