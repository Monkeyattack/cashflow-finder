import { Router, Request, Response } from 'express';
import { pool, queries } from '../database';
import type { ApiResponse, ListingNormalized, ListingsQuery } from '../../types';

export const listingRoutes = Router();

// GET /listings - Search/list normalized listings
listingRoutes.get('/', async (req: Request, res: Response) => {
  try {
    const q: ListingsQuery = {
      county_code: req.query.county_code as string | undefined,
      auction_event_id: req.query.auction_event_id as string | undefined,
      status: req.query.status as string | undefined,
      property_type: req.query.property_type as string | undefined,
      min_bid_min: req.query.min_bid_min ? Number(req.query.min_bid_min) : undefined,
      min_bid_max: req.query.min_bid_max ? Number(req.query.min_bid_max) : undefined,
      sale_date_from: req.query.sale_date_from as string | undefined,
      sale_date_to: req.query.sale_date_to as string | undefined,
      min_confidence: req.query.min_confidence ? Number(req.query.min_confidence) : undefined,
      city: req.query.city as string | undefined,
      zip_code: req.query.zip_code as string | undefined,
      sort_by: (req.query.sort_by as ListingsQuery['sort_by']) || 'sale_date',
      sort_order: (req.query.sort_order as 'asc' | 'desc') || 'desc',
      page: req.query.page ? Math.max(1, Number(req.query.page)) : 1,
      limit: req.query.limit ? Math.min(100, Math.max(1, Number(req.query.limit))) : 25,
    };

    const offset = ((q.page || 1) - 1) * (q.limit || 25);

    const params = [
      q.county_code || null,
      q.auction_event_id || null,
      q.status || null,
      q.property_type || null,
      q.min_bid_min ?? null,
      q.min_bid_max ?? null,
      q.sale_date_from || null,
      q.sale_date_to || null,
      q.min_confidence ?? null,
      q.city || null,
      q.zip_code || null,
    ];

    // Get count
    const countResult = await pool.query(queries.countListings, params);
    const total = parseInt(countResult.rows[0].count);

    // Validate sort column
    const allowedSorts = ['sale_date', 'minimum_bid', 'confidence_score', 'created_at'];
    const sortCol = allowedSorts.includes(q.sort_by || '') ? q.sort_by : 'sale_date';
    const sortDir = q.sort_order === 'asc' ? 'ASC' : 'DESC';

    // Get listings with dynamic sort
    const listingsQuery = queries.searchListings + ` ORDER BY ln.${sortCol} ${sortDir} LIMIT $12 OFFSET $13`;
    const { rows } = await pool.query(listingsQuery, [...params, q.limit, offset]);

    const response: ApiResponse<ListingNormalized[]> = {
      success: true,
      data: rows,
      pagination: {
        total,
        page: q.page || 1,
        limit: q.limit || 25,
        has_more: offset + (q.limit || 25) < total,
      },
    };
    res.json(response);
  } catch (error) {
    console.error('Error searching listings:', error);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to search listings' },
    });
  }
});

// GET /listings/:id - Get a single listing with risk flags
listingRoutes.get('/:id', async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(queries.getListing, [req.params.id]);

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Listing not found' },
      });
    }

    const response: ApiResponse<ListingNormalized> = {
      success: true,
      data: rows[0],
    };
    res.json(response);
  } catch (error) {
    console.error('Error fetching listing:', error);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch listing' },
    });
  }
});
