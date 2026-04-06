import { randomUUID } from 'crypto';
import { pool, queries } from '../database';
import { eventBus } from './EventBus';
import { SourceMonitorAgent } from '../agents/SourceMonitorAgent';
import { FetchAgent } from '../agents/FetchAgent';
import { DocumentClassifierAgent } from '../agents/DocumentClassifierAgent';
import { FieldExtractionAgent } from '../agents/FieldExtractionAgent';
import { CanonicalMappingAgent } from '../agents/CanonicalMappingAgent';
import { DeduplicationAgent } from '../agents/DeduplicationAgent';
import { RiskFlaggingAgent } from '../agents/RiskFlaggingAgent';
import { QAReviewAgent } from '../agents/QAReviewAgent';
import type { PipelineStats } from '../../types';

export class PipelineRunner {
  private stats: PipelineStats = {
    listings_fetched: 0,
    listings_extracted: 0,
    listings_normalized: 0,
    listings_published: 0,
    listings_skipped: 0,
    errors: 0,
    duration_ms: 0,
  };

  constructor() {
    this.registerAgents();
  }

  private registerAgents(): void {
    const sourceMonitor = new SourceMonitorAgent();
    const fetcher = new FetchAgent();
    const classifier = new DocumentClassifierAgent();
    const extractor = new FieldExtractionAgent();
    const mapper = new CanonicalMappingAgent();
    const deduper = new DeduplicationAgent();
    const riskFlagger = new RiskFlaggingAgent();
    const qa = new QAReviewAgent();

    // Wire the pipeline: each agent listens for the previous agent's output event
    eventBus.on('source_changed', async (event) => {
      await fetcher.process(event);
    });
    eventBus.on('fetched', async (event) => {
      this.stats.listings_fetched++;
      await classifier.process(event);
    });
    eventBus.on('classified', async (event) => {
      await extractor.process(event);
    });
    eventBus.on('extracted', async (event) => {
      this.stats.listings_extracted++;
      await mapper.process(event);
    });
    eventBus.on('mapped', async (event) => {
      this.stats.listings_normalized++;
      await deduper.process(event);
    });
    eventBus.on('deduped', async (event) => {
      await riskFlagger.process(event);
    });
    eventBus.on('risk_flagged', async (event) => {
      await qa.process(event);
    });
    eventBus.on('qa_passed', async (event) => {
      this.stats.listings_published++;
    });

    // Use source monitor as the entry point
    this.sourceMonitor = sourceMonitor;
  }

  private sourceMonitor!: SourceMonitorAgent;

  async run(countyCode: string): Promise<{ runId: string; stats: PipelineStats }> {
    const runId = randomUUID();
    const startTime = Date.now();

    // Reset stats
    this.stats = {
      listings_fetched: 0,
      listings_extracted: 0,
      listings_normalized: 0,
      listings_published: 0,
      listings_skipped: 0,
      errors: 0,
      duration_ms: 0,
    };

    // Create the pipeline run record
    await pool.query(queries.createPipelineRun, [runId, countyCode]);

    let finalStatus: 'completed' | 'failed' | 'partial' = 'completed';
    let errorMessage: string | null = null;

    try {
      // Kick off the pipeline from source monitor
      await this.sourceMonitor.run({ runId, countyCode });
    } catch (error) {
      finalStatus = 'failed';
      errorMessage = error instanceof Error ? error.message : String(error);
      this.stats.errors++;
    }

    this.stats.duration_ms = Date.now() - startTime;

    if (this.stats.errors > 0 && this.stats.listings_published > 0) {
      finalStatus = 'partial';
    }

    // Update the run record
    await pool.query(queries.completePipelineRun, [
      runId,
      finalStatus,
      JSON.stringify(this.stats),
      errorMessage,
    ]);

    return { runId, stats: this.stats };
  }
}
