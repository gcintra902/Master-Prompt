import type { Express, Request, Response } from "express";
import pool from "./db";

function detectCircularDeps(steps: { step_code: string; dependency_codes: string[] }[]): string[] {
  const visited = new Set<string>();
  const recursionStack = new Set<string>();
  const errors: string[] = [];
  const stepMap = new Map(steps.map(s => [s.step_code, s]));

  function dfs(code: string, path: string[]): boolean {
    if (recursionStack.has(code)) {
      errors.push(`Circular dependency detected: ${[...path, code].join(' -> ')}`);
      return true;
    }
    if (visited.has(code)) return false;
    visited.add(code);
    recursionStack.add(code);
    const step = stepMap.get(code);
    if (step) {
      for (const dep of step.dependency_codes) {
        if (dfs(dep, [...path, code])) return true;
      }
    }
    recursionStack.delete(code);
    return false;
  }

  for (const step of steps) {
    visited.clear();
    recursionStack.clear();
    dfs(step.step_code, []);
  }
  return errors;
}

async function evaluateUnlocks(houseId: string) {
  const { rows: tasks } = await pool.query(
    `SELECT * FROM house_tasks WHERE house_id = $1 ORDER BY sort_order`,
    [houseId]
  );

  const taskMap = new Map(tasks.map((t: any) => [t.step_code, t]));
  const updates: { id: string; newStatus: string }[] = [];

  for (const task of tasks) {
    if (task.status === 'BLOCKED' || task.status === 'DONE' || task.status === 'IN_PROGRESS' || task.status === 'CANCELED') continue;

    const deps = task.dependency_codes || [];
    if (deps.length === 0) {
      if (task.status === 'LOCKED') {
        updates.push({ id: task.id, newStatus: 'READY' });
      }
      continue;
    }

    const depTasks = deps.map((code: string) => taskMap.get(code)).filter(Boolean);
    if (depTasks.length === 0) {
      if (task.status === 'LOCKED') {
        updates.push({ id: task.id, newStatus: 'READY' });
      }
      continue;
    }

    let shouldUnlock = false;
    if (task.unlock_rule === 'ANY_DEPENDENCY_DONE') {
      shouldUnlock = depTasks.some((d: any) => d.status === 'DONE');
    } else {
      shouldUnlock = depTasks.every((d: any) => d.status === 'DONE');
    }

    if (shouldUnlock && task.status === 'LOCKED') {
      updates.push({ id: task.id, newStatus: 'READY' });
    } else if (!shouldUnlock && task.status === 'READY') {
      updates.push({ id: task.id, newStatus: 'LOCKED' });
    }
  }

  for (const upd of updates) {
    await pool.query(
      `UPDATE house_tasks SET status = $1, last_status_change_at = NOW() WHERE id = $2`,
      [upd.newStatus, upd.id]
    );
    await pool.query(
      `INSERT INTO task_events (house_task_id, house_id, event_type, old_value, new_value) VALUES ($1, $2, 'STATUS_CHANGE', 'LOCKED', $3)`,
      [upd.id, houseId, upd.newStatus]
    );
  }
}

async function cloneTemplateToHouse(houseId: string, templateId: string, startDate: string) {
  const { rows: steps } = await pool.query(
    `SELECT * FROM template_steps WHERE template_id = $1 ORDER BY sort_order`,
    [templateId]
  );

  if (steps.length === 0) return;

  let currentDate = new Date(startDate);

  const stepMap = new Map<string, any>();
  for (const step of steps) {
    stepMap.set(step.step_code, step);
  }

  const sortedSteps = topologicalSort(steps);

  const plannedDates = new Map<string, { start: Date; finish: Date }>();

  for (const step of sortedSteps) {
    let latestDepEnd = new Date(startDate);

    if (step.dependency_codes && step.dependency_codes.length > 0) {
      for (const depCode of step.dependency_codes) {
        const depDates = plannedDates.get(depCode);
        if (depDates && depDates.finish > latestDepEnd) {
          latestDepEnd = new Date(depDates.finish);
        }
      }
      latestDepEnd.setDate(latestDepEnd.getDate() + 1);
    }

    const finish = new Date(latestDepEnd);
    finish.setDate(finish.getDate() + (step.default_duration_days || 1) - 1);

    plannedDates.set(step.step_code, { start: latestDepEnd, finish });

    const hasDeps = step.dependency_codes && step.dependency_codes.length > 0;
    const initialStatus = hasDeps ? 'LOCKED' : 'READY';

    await pool.query(
      `INSERT INTO house_tasks (house_id, template_step_id, step_code, phase, title, step_type, trade, status, dependency_codes, unlock_rule, planned_start, planned_finish, sort_order, priority, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        houseId,
        step.id,
        step.step_code,
        step.phase,
        step.title,
        step.step_type,
        step.trade,
        initialStatus,
        step.dependency_codes || [],
        step.unlock_rule || 'ALL_DEPENDENCIES_DONE',
        latestDepEnd.toISOString().split('T')[0],
        finish.toISOString().split('T')[0],
        step.sort_order,
        step.sort_order,
        step.notes || '',
      ]
    );
  }
}

function topologicalSort(steps: any[]): any[] {
  const stepMap = new Map(steps.map(s => [s.step_code, s]));
  const visited = new Set<string>();
  const result: any[] = [];

  function visit(code: string) {
    if (visited.has(code)) return;
    visited.add(code);
    const step = stepMap.get(code);
    if (!step) return;
    for (const dep of (step.dependency_codes || [])) {
      visit(dep);
    }
    result.push(step);
  }

  for (const step of steps) {
    visit(step.step_code);
  }
  return result;
}

export function registerTimelineRoutes(app: Express) {
  // === TEMPLATES ===

  app.get("/api/timeline/templates", async (_req: Request, res: Response) => {
    try {
      const { rows } = await pool.query(`SELECT t.*, (SELECT COUNT(*) FROM template_steps WHERE template_id = t.id) as step_count FROM templates t ORDER BY t.created_at DESC`);
      res.json(rows);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/timeline/templates/:id", async (req: Request, res: Response) => {
    try {
      const { rows: templates } = await pool.query(`SELECT * FROM templates WHERE id = $1`, [req.params.id]);
      if (templates.length === 0) return res.status(404).json({ error: "Template not found" });
      const { rows: steps } = await pool.query(`SELECT * FROM template_steps WHERE template_id = $1 ORDER BY sort_order`, [req.params.id]);
      res.json({ ...templates[0], steps });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/timeline/templates", async (req: Request, res: Response) => {
    try {
      const { name, description, steps } = req.body;
      if (!name) return res.status(400).json({ error: "Name is required" });

      if (steps && steps.length > 0) {
        const circularErrors = detectCircularDeps(steps);
        if (circularErrors.length > 0) {
          return res.status(400).json({ error: circularErrors.join('; ') });
        }
      }

      const { rows } = await pool.query(
        `INSERT INTO templates (name, description) VALUES ($1, $2) RETURNING *`,
        [name, description || '']
      );
      const template = rows[0];

      if (steps && steps.length > 0) {
        for (let i = 0; i < steps.length; i++) {
          const s = steps[i];
          await pool.query(
            `INSERT INTO template_steps (template_id, step_code, phase, title, default_duration_days, step_type, trade, dependency_codes, unlock_rule, notes, sort_order)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [template.id, s.step_code, s.phase, s.title, s.default_duration_days || 1, s.step_type || 'WORK', s.trade || '', s.dependency_codes || [], s.unlock_rule || 'ALL_DEPENDENCIES_DONE', s.notes || '', s.sort_order ?? i]
          );
        }
      }

      const { rows: stepsResult } = await pool.query(`SELECT * FROM template_steps WHERE template_id = $1 ORDER BY sort_order`, [template.id]);
      res.json({ ...template, steps: stepsResult });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete("/api/timeline/templates/:id", async (req: Request, res: Response) => {
    try {
      await pool.query(`DELETE FROM templates WHERE id = $1`, [req.params.id]);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // === HOUSES ===

  app.get("/api/timeline/houses", async (_req: Request, res: Response) => {
    try {
      const { rows } = await pool.query(`
        SELECT h.*,
          t.name as template_name,
          (SELECT COUNT(*) FROM house_tasks WHERE house_id = h.id) as task_count,
          (SELECT COUNT(*) FROM house_tasks WHERE house_id = h.id AND status = 'DONE') as done_count
        FROM houses h
        LEFT JOIN templates t ON h.template_id = t.id
        ORDER BY h.created_at DESC
      `);
      res.json(rows);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/timeline/houses/:id", async (req: Request, res: Response) => {
    try {
      const { rows: houses } = await pool.query(`
        SELECT h.*, t.name as template_name
        FROM houses h
        LEFT JOIN templates t ON h.template_id = t.id
        WHERE h.id = $1
      `, [req.params.id]);
      if (houses.length === 0) return res.status(404).json({ error: "House not found" });
      const { rows: tasks } = await pool.query(`SELECT * FROM house_tasks WHERE house_id = $1 ORDER BY sort_order, planned_start`, [req.params.id]);
      res.json({ ...houses[0], tasks });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/timeline/houses", async (req: Request, res: Response) => {
    try {
      const { address, lot_or_job_id, county, start_date, template_id, notes } = req.body;
      if (!address) return res.status(400).json({ error: "Address is required" });
      if (!template_id) return res.status(400).json({ error: "Template is required" });

      const { rows: templateCheck } = await pool.query(`SELECT id FROM templates WHERE id = $1`, [template_id]);
      if (templateCheck.length === 0) return res.status(400).json({ error: "Template not found" });

      const startDateValue = start_date || new Date().toISOString().split('T')[0];

      const { rows } = await pool.query(
        `INSERT INTO houses (address, lot_or_job_id, county, start_date, template_id, notes) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [address, lot_or_job_id || '', county || '', startDateValue, template_id, notes || '']
      );
      const house = rows[0];

      await cloneTemplateToHouse(house.id, template_id, startDateValue);

      const { rows: tasks } = await pool.query(`SELECT * FROM house_tasks WHERE house_id = $1 ORDER BY sort_order`, [house.id]);
      res.json({ ...house, tasks, task_count: tasks.length, done_count: 0 });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.put("/api/timeline/houses/:id", async (req: Request, res: Response) => {
    try {
      const { status, notes, address, county } = req.body;
      const updates: string[] = [];
      const values: any[] = [];
      let idx = 1;

      if (status) { updates.push(`status = $${idx++}`); values.push(status); }
      if (notes !== undefined) { updates.push(`notes = $${idx++}`); values.push(notes); }
      if (address) { updates.push(`address = $${idx++}`); values.push(address); }
      if (county !== undefined) { updates.push(`county = $${idx++}`); values.push(county); }
      updates.push(`updated_at = NOW()`);

      if (updates.length <= 1) return res.status(400).json({ error: "No fields to update" });

      values.push(req.params.id);
      const { rows } = await pool.query(
        `UPDATE houses SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
        values
      );
      res.json(rows[0]);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete("/api/timeline/houses/:id", async (req: Request, res: Response) => {
    try {
      await pool.query(`DELETE FROM houses WHERE id = $1`, [req.params.id]);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // === TASK STATUS ===

  app.put("/api/timeline/tasks/:id/status", async (req: Request, res: Response) => {
    try {
      const { status } = req.body;
      const validStatuses = ['LOCKED', 'READY', 'IN_PROGRESS', 'DONE', 'BLOCKED', 'CANCELED'];
      if (!validStatuses.includes(status)) return res.status(400).json({ error: "Invalid status" });

      const { rows: tasks } = await pool.query(`SELECT * FROM house_tasks WHERE id = $1`, [req.params.id]);
      if (tasks.length === 0) return res.status(404).json({ error: "Task not found" });

      const task = tasks[0];
      const oldStatus = task.status;

      const updateFields: any = { status, last_status_change_at: 'NOW()' };

      if (status === 'IN_PROGRESS' && !task.actual_start) {
        await pool.query(
          `UPDATE house_tasks SET status = $1, actual_start = CURRENT_DATE, last_status_change_at = NOW() WHERE id = $2`,
          [status, req.params.id]
        );
      } else if (status === 'DONE') {
        await pool.query(
          `UPDATE house_tasks SET status = $1, actual_finish = CURRENT_DATE, last_status_change_at = NOW() WHERE id = $2`,
          [status, req.params.id]
        );
      } else {
        await pool.query(
          `UPDATE house_tasks SET status = $1, last_status_change_at = NOW() WHERE id = $2`,
          [status, req.params.id]
        );
      }

      await pool.query(
        `INSERT INTO task_events (house_task_id, house_id, event_type, old_value, new_value) VALUES ($1, $2, 'STATUS_CHANGE', $3, $4)`,
        [req.params.id, task.house_id, oldStatus, status]
      );

      if (status === 'DONE' || oldStatus === 'DONE') {
        await evaluateUnlocks(task.house_id);
      }

      const { rows: updated } = await pool.query(`SELECT * FROM house_tasks WHERE house_id = $1 ORDER BY sort_order, planned_start`, [task.house_id]);
      res.json({ task: updated.find((t: any) => t.id === req.params.id), allTasks: updated });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // === DAILY VIEW ===

  app.get("/api/timeline/daily", async (req: Request, res: Response) => {
    try {
      const { start_date, end_date, county, trade, status } = req.query;

      let query = `
        SELECT ht.*, h.address as house_address, h.lot_or_job_id, h.county as house_county
        FROM house_tasks ht
        JOIN houses h ON ht.house_id = h.id
        WHERE h.status = 'ACTIVE'
      `;
      const values: any[] = [];
      let idx = 1;

      if (start_date) {
        query += ` AND ht.planned_start >= $${idx++}`;
        values.push(start_date);
      }
      if (end_date) {
        query += ` AND ht.planned_start <= $${idx++}`;
        values.push(end_date);
      }
      if (county) {
        query += ` AND h.county ILIKE $${idx++}`;
        values.push(`%${county}%`);
      }
      if (trade) {
        query += ` AND ht.trade ILIKE $${idx++}`;
        values.push(`%${trade}%`);
      }
      if (status) {
        const statusArr = (status as string).split(',');
        query += ` AND ht.status = ANY($${idx++})`;
        values.push(statusArr);
      }

      query += ` ORDER BY ht.planned_start ASC, ht.priority ASC, h.address ASC`;

      const { rows } = await pool.query(query, values);

      const grouped: Record<string, any[]> = {};
      for (const task of rows) {
        const dateKey = task.planned_start ? new Date(task.planned_start).toISOString().split('T')[0] : 'Unscheduled';
        if (!grouped[dateKey]) grouped[dateKey] = [];
        grouped[dateKey].push(task);
      }

      res.json({ tasks: rows, grouped });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // === TRADES LIST ===

  app.get("/api/timeline/trades", async (_req: Request, res: Response) => {
    try {
      const { rows } = await pool.query(`SELECT DISTINCT trade FROM house_tasks WHERE trade != '' ORDER BY trade`);
      res.json(rows.map((r: any) => r.trade));
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // === SEED DATA ===

  app.post("/api/timeline/seed", async (_req: Request, res: Response) => {
    try {
      const { rows: existing } = await pool.query(`SELECT COUNT(*) as cnt FROM templates`);
      if (parseInt(existing[0].cnt) > 0) {
        return res.json({ message: "Seed data already exists" });
      }

      const { rows: templateRows } = await pool.query(
        `INSERT INTO templates (name, description) VALUES ($1, $2) RETURNING *`,
        ['Standard Residential Build', 'Complete residential construction template with 12 phases from permits to handover']
      );
      const templateId = templateRows[0].id;

      const seedSteps = [
        { step_code: 'PERMIT', phase: 'Pre-Construction', title: 'Building Permit Application', duration: 5, type: 'WORK', trade: 'Admin', deps: [], order: 1 },
        { step_code: 'PERMIT_INSPECT', phase: 'Pre-Construction', title: 'Permit Approval Inspection', duration: 2, type: 'INSPECTION', trade: 'Inspector', deps: ['PERMIT'], order: 2 },
        { step_code: 'SITE_PREP', phase: 'Site Work', title: 'Site Preparation & Grading', duration: 3, type: 'WORK', trade: 'Excavation', deps: ['PERMIT_INSPECT'], order: 3 },
        { step_code: 'FOUNDATION', phase: 'Foundation', title: 'Foundation Pour', duration: 5, type: 'WORK', trade: 'Concrete', deps: ['SITE_PREP'], order: 4 },
        { step_code: 'FOUND_INSPECT', phase: 'Foundation', title: 'Foundation Inspection', duration: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['FOUNDATION'], order: 5 },
        { step_code: 'FRAMING', phase: 'Structure', title: 'Framing & Structural Work', duration: 10, type: 'WORK', trade: 'Framing', deps: ['FOUND_INSPECT'], order: 6 },
        { step_code: 'ROOFING', phase: 'Structure', title: 'Roofing Installation', duration: 4, type: 'WORK', trade: 'Roofing', deps: ['FRAMING'], order: 7 },
        { step_code: 'PLUMBING', phase: 'Rough-Ins', title: 'Plumbing Rough-In', duration: 5, type: 'WORK', trade: 'Plumbing', deps: ['FRAMING'], order: 8 },
        { step_code: 'ELECTRICAL', phase: 'Rough-Ins', title: 'Electrical Rough-In', duration: 5, type: 'WORK', trade: 'Electrical', deps: ['FRAMING'], order: 9 },
        { step_code: 'HVAC', phase: 'Rough-Ins', title: 'HVAC Installation', duration: 4, type: 'WORK', trade: 'HVAC', deps: ['FRAMING'], order: 10 },
        { step_code: 'DRYWALL', phase: 'Interior', title: 'Drywall Installation', duration: 5, type: 'WORK', trade: 'Drywall', deps: ['PLUMBING', 'ELECTRICAL', 'HVAC'], order: 11 },
        { step_code: 'INTERIOR', phase: 'Interior', title: 'Interior Finishes (Paint, Trim, Flooring)', duration: 8, type: 'WORK', trade: 'Interior', deps: ['DRYWALL'], order: 12 },
        { step_code: 'EXTERIOR', phase: 'Exterior', title: 'Exterior Finishes & Siding', duration: 5, type: 'WORK', trade: 'Exterior', deps: ['ROOFING'], order: 13 },
        { step_code: 'LANDSCAPE', phase: 'Exterior', title: 'Landscaping & Hardscape', duration: 4, type: 'WORK', trade: 'Landscaping', deps: ['EXTERIOR'], order: 14 },
        { step_code: 'FINAL_INSPECT', phase: 'Closeout', title: 'Final Building Inspection', duration: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['INTERIOR', 'LANDSCAPE'], order: 15 },
        { step_code: 'HANDOVER', phase: 'Closeout', title: 'Client Walkthrough & Handover', duration: 1, type: 'MILESTONE', trade: 'Admin', deps: ['FINAL_INSPECT'], order: 16 },
      ];

      for (const s of seedSteps) {
        await pool.query(
          `INSERT INTO template_steps (template_id, step_code, phase, title, default_duration_days, step_type, trade, dependency_codes, unlock_rule, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [templateId, s.step_code, s.phase, s.title, s.duration, s.type, s.trade, s.deps, 'ALL_DEPENDENCIES_DONE', s.order]
        );
      }

      const today = new Date();
      const house1Start = new Date(today);
      house1Start.setDate(house1Start.getDate() - 10);
      const house2Start = new Date(today);
      house2Start.setDate(house2Start.getDate() - 3);

      const { rows: h1 } = await pool.query(
        `INSERT INTO houses (address, lot_or_job_id, county, start_date, template_id, notes) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        ['142 Oakwood Drive', 'LOT-001', 'Riverside County', house1Start.toISOString().split('T')[0], templateId, 'Phase 1 development - priority build']
      );
      await cloneTemplateToHouse(h1[0].id, templateId, house1Start.toISOString().split('T')[0]);

      const { rows: h2 } = await pool.query(
        `INSERT INTO houses (address, lot_or_job_id, county, start_date, template_id, notes) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        ['89 Maple Court', 'LOT-002', 'Springfield Township', house2Start.toISOString().split('T')[0], templateId, 'Standard residential build']
      );
      await cloneTemplateToHouse(h2[0].id, templateId, house2Start.toISOString().split('T')[0]);

      res.json({ message: "Seed data created successfully", templateId, houses: [h1[0].id, h2[0].id] });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });
}
