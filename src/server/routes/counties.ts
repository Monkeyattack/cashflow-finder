import { Router, Request, Response } from 'express';
import { pool, queries } from '../database';
import type { ApiResponse, County, LegalProfile } from '../../types';

export const countyRoutes = Router();

// GET /counties - List all supported counties
countyRoutes.get('/', async (_req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(queries.getAllCounties);

    const response: ApiResponse<County[]> = {
      success: true,
      data: rows,
    };
    res.json(response);
  } catch (error) {
    console.error('Error fetching counties:', error);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch counties' },
    });
  }
});

// GET /counties/:code - Get a single county
countyRoutes.get('/:code', async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(queries.getCounty, [req.params.code]);

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'County not found' },
      });
    }

    const response: ApiResponse<County> = {
      success: true,
      data: rows[0],
    };
    res.json(response);
  } catch (error) {
    console.error('Error fetching county:', error);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch county' },
    });
  }
});

// GET /counties/:code/legal - Get county legal profile
countyRoutes.get('/:code/legal', async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(queries.getLegalProfile, [req.params.code]);

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Legal profile not found for this county' },
      });
    }

    const response: ApiResponse<LegalProfile> = {
      success: true,
      data: rows[0],
    };
    res.json(response);
  } catch (error) {
    console.error('Error fetching legal profile:', error);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch legal profile' },
    });
  }
});
