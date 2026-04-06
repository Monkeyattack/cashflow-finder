import { pool } from './index';

/**
 * Seeds Dallas + Collin county profiles, legal data, and initial auction records.
 */
export async function seedDatabase(): Promise<void> {
  console.log('Seeding database...');

  // ---- Counties ----
  await pool.query(
    `INSERT INTO counties (county_code, county_name, state, sale_model, redemption_rules_json, bidder_requirements_json, metadata_json)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (county_code) DO UPDATE SET
       sale_model = EXCLUDED.sale_model,
       redemption_rules_json = EXCLUDED.redemption_rules_json,
       bidder_requirements_json = EXCLUDED.bidder_requirements_json,
       metadata_json = EXCLUDED.metadata_json`,
    [
      'dallas',
      'Dallas County',
      'TX',
      'online_auction',
      JSON.stringify({
        period_months: 6,
        penalty_rate: 0.25,
        penalty_type: 'flat',
        description:
          'Texas Tax Code Sec. 34.21: Residential homestead and agricultural land have a 2-year right of redemption. All other property has a 6-month (180-day) redemption period. Redemption requires payment of bid amount plus 25% penalty.',
        statute_reference: 'Tex. Tax Code § 34.21',
      }),
      JSON.stringify({
        registration_required: true,
        deposit_required: true,
        deposit_amount: null,
        payment_methods: ['wire_transfer'],
        tax_clearance_required: false,
        description:
          'Online auction via RealAuction platform. Bidders must register in advance. Payment by wire transfer within 24 hours of winning bid.',
      }),
      JSON.stringify({
        auction_platform: 'RealAuction',
        schedule: 'First Tuesday of each month',
        website: 'https://www.dallascounty.org/government/tax/tax-sales.php',
        phone: '214-653-7811',
      }),
    ]
  );

  await pool.query(
    `INSERT INTO counties (county_code, county_name, state, sale_model, redemption_rules_json, bidder_requirements_json, metadata_json)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (county_code) DO UPDATE SET
       sale_model = EXCLUDED.sale_model,
       redemption_rules_json = EXCLUDED.redemption_rules_json,
       bidder_requirements_json = EXCLUDED.bidder_requirements_json,
       metadata_json = EXCLUDED.metadata_json`,
    [
      'collin',
      'Collin County',
      'TX',
      'in_person',
      JSON.stringify({
        period_months: 6,
        penalty_rate: 0.25,
        penalty_type: 'flat',
        description:
          'Texas Tax Code Sec. 34.21: Residential homestead and agricultural land have a 2-year right of redemption. All other property has a 6-month (180-day) redemption period. Redemption requires payment of bid amount plus 25% penalty.',
        statute_reference: 'Tex. Tax Code § 34.21',
      }),
      JSON.stringify({
        registration_required: true,
        deposit_required: false,
        deposit_amount: null,
        payment_methods: ['cashiers_check', 'money_order'],
        tax_clearance_required: true,
        description:
          'In-person auction at McKinney courthouse. Bidders must present a no-delinquent-tax certificate from the county tax office. Payment by cashier\'s check or money order due same day.',
      }),
      JSON.stringify({
        auction_location: 'Collin County Courthouse, 2100 Bloomdale Rd, McKinney, TX 75071',
        schedule: 'First Tuesday of each month',
        website: 'https://www.collincountytx.gov/tax_assessor_collector/Pages/tax-sales.aspx',
        phone: '972-547-5020',
      }),
    ]
  );

  // ---- Legal Profiles ----
  await pool.query(
    `INSERT INTO legal_profiles (county_code, redemption_summary, title_risk_summary, redemption_period_months, penalty_rate, key_statutes, process_notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT ON CONSTRAINT idx_legal_profiles_county DO UPDATE SET
       redemption_summary = EXCLUDED.redemption_summary,
       title_risk_summary = EXCLUDED.title_risk_summary,
       redemption_period_months = EXCLUDED.redemption_period_months,
       penalty_rate = EXCLUDED.penalty_rate,
       key_statutes = EXCLUDED.key_statutes,
       process_notes = EXCLUDED.process_notes`,
    [
      'dallas',
      'Standard Texas redemption rules apply. Non-homestead, non-agricultural properties have 180-day redemption period at 25% penalty. Homestead and ag properties have 2-year redemption at 25% penalty. Dallas County uses online auction through RealAuction platform.',
      'Tax sale purchases convey title via Sheriff\'s Deed (Constable\'s Deed). Title is subject to right of redemption. Federal tax liens survive the sale (IRS has 120-day right of redemption per 26 USC § 7425). Always recommend title search and title insurance post-redemption period.',
      6,
      0.25,
      JSON.stringify([
        {
          code: 'Tex. Tax Code § 34.01',
          title: 'Sale of Property',
          summary: 'Governs the conduct of tax sales including notice requirements and bidding procedures.',
        },
        {
          code: 'Tex. Tax Code § 34.21',
          title: 'Right of Redemption',
          summary: 'Establishes redemption periods: 6 months for non-homestead; 2 years for homestead and agricultural property.',
        },
        {
          code: 'Tex. Tax Code § 33.06',
          title: 'Deferred Collection of Taxes',
          summary: 'Allows certain property owners (65+, disabled) to defer tax collection.',
        },
        {
          code: '26 USC § 7425',
          title: 'Federal Tax Lien Discharge',
          summary: 'IRS has 120-day right of redemption after tax sale. Federal tax liens may survive the sale.',
        },
      ]),
      'Dallas County tax sales are conducted online via RealAuction. Sales typically occur the first Tuesday of each month at 10:00 AM. The county publishes the sale list approximately 3 weeks before the sale. Struck-off properties (no bids) become available for resale. Wire transfer payment required within 24 hours.',
    ]
  );

  await pool.query(
    `INSERT INTO legal_profiles (county_code, redemption_summary, title_risk_summary, redemption_period_months, penalty_rate, key_statutes, process_notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT ON CONSTRAINT idx_legal_profiles_county DO UPDATE SET
       redemption_summary = EXCLUDED.redemption_summary,
       title_risk_summary = EXCLUDED.title_risk_summary,
       redemption_period_months = EXCLUDED.redemption_period_months,
       penalty_rate = EXCLUDED.penalty_rate,
       key_statutes = EXCLUDED.key_statutes,
       process_notes = EXCLUDED.process_notes`,
    [
      'collin',
      'Standard Texas redemption rules apply. Non-homestead, non-agricultural properties have 180-day redemption period at 25% penalty. Homestead and ag properties have 2-year redemption at 25% penalty. Collin County conducts in-person auctions at the McKinney courthouse.',
      'Tax sale purchases convey title via Constable\'s Deed. Title is subject to right of redemption. Federal tax liens survive the sale. Collin County requires a no-delinquent-tax certificate to bid, which provides some additional assurance of bidder qualification. Always recommend title search.',
      6,
      0.25,
      JSON.stringify([
        {
          code: 'Tex. Tax Code § 34.01',
          title: 'Sale of Property',
          summary: 'Governs the conduct of tax sales including notice requirements and bidding procedures.',
        },
        {
          code: 'Tex. Tax Code § 34.21',
          title: 'Right of Redemption',
          summary: 'Establishes redemption periods: 6 months for non-homestead; 2 years for homestead and agricultural property.',
        },
        {
          code: 'Tex. Tax Code § 34.015',
          title: 'Bidder Registration',
          summary: 'Counties may require bidder registration and tax clearance certificates before participation.',
        },
        {
          code: '26 USC § 7425',
          title: 'Federal Tax Lien Discharge',
          summary: 'IRS has 120-day right of redemption after tax sale. Federal tax liens may survive the sale.',
        },
      ]),
      'Collin County tax sales are held in person at the courthouse in McKinney on the first Tuesday of each month. Bidders MUST obtain a no-delinquent-tax certificate from the Collin County Tax Assessor-Collector office before the sale. Payment by cashier\'s check or money order due same day. The county posts the sale list on their website approximately 3 weeks prior.',
    ]
  );

  // ---- Sample upcoming auctions ----
  const nextFirstTuesday = getNextFirstTuesday();
  const followingFirstTuesday = getNextFirstTuesday(
    new Date(nextFirstTuesday.getTime() + 7 * 24 * 60 * 60 * 1000)
  );

  await pool.query(
    `INSERT INTO auctions (auction_event_id, county_code, auction_date, auction_type, source_url, status)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (auction_event_id) DO NOTHING`,
    [
      `dallas-${formatDate(nextFirstTuesday)}`,
      'dallas',
      nextFirstTuesday,
      'monthly',
      'https://www.dallascounty.org/government/tax/tax-sales.php',
      'upcoming',
    ]
  );

  await pool.query(
    `INSERT INTO auctions (auction_event_id, county_code, auction_date, auction_type, source_url, status)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (auction_event_id) DO NOTHING`,
    [
      `collin-${formatDate(nextFirstTuesday)}`,
      'collin',
      nextFirstTuesday,
      'monthly',
      'https://www.collincountytx.gov/tax_assessor_collector/Pages/tax-sales.aspx',
      'upcoming',
    ]
  );

  await pool.query(
    `INSERT INTO auctions (auction_event_id, county_code, auction_date, auction_type, source_url, status)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (auction_event_id) DO NOTHING`,
    [
      `dallas-${formatDate(followingFirstTuesday)}`,
      'dallas',
      followingFirstTuesday,
      'monthly',
      'https://www.dallascounty.org/government/tax/tax-sales.php',
      'upcoming',
    ]
  );

  await pool.query(
    `INSERT INTO auctions (auction_event_id, county_code, auction_date, auction_type, source_url, status)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (auction_event_id) DO NOTHING`,
    [
      `collin-${formatDate(followingFirstTuesday)}`,
      'collin',
      followingFirstTuesday,
      'monthly',
      'https://www.collincountytx.gov/tax_assessor_collector/Pages/tax-sales.aspx',
      'upcoming',
    ]
  );

  console.log('Database seeded successfully.');
}

function getNextFirstTuesday(after: Date = new Date()): Date {
  const d = new Date(after);
  d.setDate(1);
  // Move to next month if we're past the first Tuesday
  if (d <= after) {
    d.setMonth(d.getMonth() + 1);
    d.setDate(1);
  }
  // Find first Tuesday (day 2)
  while (d.getDay() !== 2) {
    d.setDate(d.getDate() + 1);
  }
  // If it's still before "after", try next month
  if (d <= after) {
    d.setMonth(d.getMonth() + 1);
    d.setDate(1);
    while (d.getDay() !== 2) {
      d.setDate(d.getDate() + 1);
    }
  }
  return d;
}

function formatDate(d: Date): string {
  return d.toISOString().split('T')[0];
}
