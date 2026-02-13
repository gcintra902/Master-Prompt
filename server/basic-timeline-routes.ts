import type { Express, Request, Response } from "express";
import pool from "./db";

export function registerBasicTimelineRoutes(app: Express) {
  app.get("/api/basic-timeline/homes", async (_req: Request, res: Response) => {
    try {
      const { rows } = await pool.query(`
        SELECT h.*, 
          (SELECT COUNT(*) FROM basic_entries WHERE home_id = h.id) as entry_count
        FROM basic_homes h 
        ORDER BY h.created_at DESC
      `);
      res.json(rows);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/basic-timeline/homes", async (req: Request, res: Response) => {
    try {
      const { address, lot_or_job_id, notes } = req.body;
      if (!address) return res.status(400).json({ error: "Address is required" });
      const { rows } = await pool.query(
        `INSERT INTO basic_homes (address, lot_or_job_id, notes) VALUES ($1, $2, $3) RETURNING *`,
        [address, lot_or_job_id || '', notes || '']
      );
      res.json({ ...rows[0], entry_count: 0 });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.put("/api/basic-timeline/homes/:id", async (req: Request, res: Response) => {
    try {
      const { address, lot_or_job_id, notes } = req.body;
      const updates: string[] = [];
      const values: any[] = [];
      let idx = 1;
      if (address) { updates.push(`address = $${idx++}`); values.push(address); }
      if (lot_or_job_id !== undefined) { updates.push(`lot_or_job_id = $${idx++}`); values.push(lot_or_job_id); }
      if (notes !== undefined) { updates.push(`notes = $${idx++}`); values.push(notes); }
      updates.push(`updated_at = NOW()`);
      if (updates.length <= 1) return res.status(400).json({ error: "No fields to update" });
      values.push(req.params.id);
      const { rows } = await pool.query(
        `UPDATE basic_homes SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
        values
      );
      if (rows.length === 0) return res.status(404).json({ error: "Home not found" });
      res.json(rows[0]);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete("/api/basic-timeline/homes/:id", async (req: Request, res: Response) => {
    try {
      await pool.query(`DELETE FROM basic_homes WHERE id = $1`, [req.params.id]);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/basic-timeline/homes/:id", async (req: Request, res: Response) => {
    try {
      const { rows: homes } = await pool.query(`SELECT * FROM basic_homes WHERE id = $1`, [req.params.id]);
      if (homes.length === 0) return res.status(404).json({ error: "Home not found" });
      const { rows: entries } = await pool.query(
        `SELECT * FROM basic_entries WHERE home_id = $1 ORDER BY entry_date DESC, created_at DESC`,
        [req.params.id]
      );
      res.json({ ...homes[0], entries });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/basic-timeline/entries", async (req: Request, res: Response) => {
    try {
      const { home_id, entry_date, note } = req.body;
      if (!home_id || !note) return res.status(400).json({ error: "home_id and note are required" });
      const dateVal = entry_date || new Date().toISOString().split('T')[0];
      const { rows } = await pool.query(
        `INSERT INTO basic_entries (home_id, entry_date, note) VALUES ($1, $2, $3) RETURNING *`,
        [home_id, dateVal, note]
      );
      res.json(rows[0]);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.put("/api/basic-timeline/entries/:id", async (req: Request, res: Response) => {
    try {
      const { entry_date, note } = req.body;
      const updates: string[] = [];
      const values: any[] = [];
      let idx = 1;
      if (entry_date) { updates.push(`entry_date = $${idx++}`); values.push(entry_date); }
      if (note !== undefined) { updates.push(`note = $${idx++}`); values.push(note); }
      if (updates.length === 0) return res.status(400).json({ error: "No fields to update" });
      values.push(req.params.id);
      const { rows } = await pool.query(
        `UPDATE basic_entries SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
        values
      );
      if (rows.length === 0) return res.status(404).json({ error: "Entry not found" });
      res.json(rows[0]);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete("/api/basic-timeline/entries/:id", async (req: Request, res: Response) => {
    try {
      await pool.query(`DELETE FROM basic_entries WHERE id = $1`, [req.params.id]);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });
}
