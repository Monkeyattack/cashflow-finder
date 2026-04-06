import { Router, Request, Response } from 'express';
import { pool } from '../database';
import { PipelineRunner } from '../pipeline/PipelineRunner';

export const pipelineRoutes = Router();

// POST /pipeline/run - Trigger a pipeline run for a county
pipelineRoutes.post('/run', async (req: Request, res: Response) => {
  try {
    const { county_code } = req.body;

    if (!county_code) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'county_code is required' },
      });
    }

    // Verify county exists
    const { rows } = await pool.query(
      'SELECT county_code FROM counties WHERE county_code = $1',
      [county_code]
    );
    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'County not found' },
      });
    }

    // Run the pipeline
    const runner = new PipelineRunner();
    const result = await runner.run(county_code);

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error('Pipeline run failed:', error);
    res.status(500).json({
      success: false,
      error: { code: 'PIPELINE_ERROR', message: 'Pipeline execution failed' },
    });
  }
});

// GET /pipeline/runs - List recent pipeline runs
pipelineRoutes.get('/runs', async (req: Request, res: Response) => {
  try {
    const countyCode = req.query.county_code as string | undefined;
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));

    let query = 'SELECT * FROM pipeline_runs';
    const params: unknown[] = [];

    if (countyCode) {
      query += ' WHERE county_code = $1';
      params.push(countyCode);
    }

    query += ' ORDER BY started_at DESC LIMIT $' + (params.length + 1);
    params.push(limit);

    const { rows } = await pool.query(query, params);

    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching pipeline runs:', error);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch pipeline runs' },
    });
  }
});

// GET /pipeline/runs/:id - Get a single pipeline run with events
pipelineRoutes.get('/runs/:id', async (req: Request, res: Response) => {
  try {
    const { rows: runs } = await pool.query(
      'SELECT * FROM pipeline_runs WHERE run_id = $1',
      [req.params.id]
    );

    if (runs.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Pipeline run not found' },
      });
    }

    const { rows: events } = await pool.query(
      'SELECT * FROM pipeline_events WHERE run_id = $1 ORDER BY created_at',
      [req.params.id]
    );

    res.json({
      success: true,
      data: { ...runs[0], events },
    });
  } catch (error) {
    console.error('Error fetching pipeline run:', error);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch pipeline run' },
    });
  }
});
