import { Router, Request, Response } from 'express';
import { pool, queries } from '../database';
import type { ApiResponse, Auction, AuctionsQuery } from '../../types';

export const auctionRoutes = Router();

// GET /auctions - List auctions with optional filters
auctionRoutes.get('/', async (req: Request, res: Response) => {
  try {
    const q: AuctionsQuery = {
      county_code: req.query.county_code as string | undefined,
      status: req.query.status as string | undefined,
      from_date: req.query.from_date as string | undefined,
      to_date: req.query.to_date as string | undefined,
      page: req.query.page ? Math.max(1, Number(req.query.page)) : 1,
      limit: req.query.limit ? Math.min(100, Math.max(1, Number(req.query.limit))) : 25,
    };

    const offset = ((q.page || 1) - 1) * (q.limit || 25);

    const params = [
      q.county_code || null,
      q.status || null,
      q.from_date || null,
      q.to_date || null,
    ];

    const countResult = await pool.query(queries.countAuctions, params);
    const total = parseInt(countResult.rows[0].count);

    const { rows } = await pool.query(queries.getAuctionsByCounty, [
      ...params,
      q.limit || 25,
      offset,
    ]);

    const response: ApiResponse<Auction[]> = {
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
    console.error('Error fetching auctions:', error);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch auctions' },
    });
  }
});

// GET /auctions/:id - Get a single auction with listing count
auctionRoutes.get('/:id', async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT a.*,
        (SELECT COUNT(*) FROM listings_normalized WHERE auction_event_id = a.auction_event_id AND published = true) AS listing_count
       FROM auctions a WHERE a.auction_event_id = $1`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Auction not found' },
      });
    }

    const response: ApiResponse = {
      success: true,
      data: rows[0],
    };
    res.json(response);
  } catch (error) {
    console.error('Error fetching auction:', error);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch auction' },
    });
  }
});
