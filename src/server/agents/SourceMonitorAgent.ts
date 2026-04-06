import { pool } from '../database';
import { eventBus } from '../pipeline/EventBus';
import type { AgentContext, AgentName, PipelineEventType } from '../../types';

/**
 * Source Monitor Agent
 * Detects new/changed source pages for a county's tax sale listings.
 * In V1, this checks known source URLs for each county.
 */

interface CountySource {
  county_code: string;
  source_urls: string[];
  check_method: 'html_scrape' | 'pdf_download' | 'api';
}

const COUNTY_SOURCES: Record<string, CountySource> = {
  dallas: {
    county_code: 'dallas',
    source_urls: [
      'https://www.dallascounty.org/government/tax/tax-sales.php',
    ],
    check_method: 'html_scrape',
  },
  collin: {
    county_code: 'collin',
    source_urls: [
      'https://www.collincountytx.gov/tax_assessor_collector/Pages/tax-sales.aspx',
    ],
    check_method: 'html_scrape',
  },
};

export class SourceMonitorAgent {
  readonly name: AgentName = 'source_monitor';

  async run(ctx: AgentContext): Promise<void> {
    const source = COUNTY_SOURCES[ctx.countyCode];
    if (!source) {
      console.log(`[source_monitor] No sources configured for county: ${ctx.countyCode}`);
      return;
    }

    console.log(`[source_monitor] Checking sources for ${ctx.countyCode}...`);

    for (const url of source.source_urls) {
      // In V1, we always emit source_changed to trigger the pipeline.
      // Future: compare content hash to detect actual changes.
      await eventBus.emit(ctx.runId, 'source_changed', this.name, {
        county_code: ctx.countyCode,
        source_url: url,
        check_method: source.check_method,
        detected_at: new Date().toISOString(),
      });
    }
  }
}
