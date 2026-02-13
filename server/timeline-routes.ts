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
    if (task.status === 'DONE' || task.status === 'IN_PROGRESS' || task.status === 'CANCELED' || task.status === 'BLOCKED') continue;

    const deps = task.dependency_codes || [];
    if (deps.length === 0) {
      continue;
    }

    const depTasks = deps.map((code: string) => taskMap.get(code)).filter(Boolean);
    if (depTasks.length === 0) {
      continue;
    }

    let shouldUnlock = false;
    if (task.unlock_rule === 'ANY_DEPENDENCY_DONE') {
      shouldUnlock = depTasks.some((d: any) => d.status === 'DONE');
    } else {
      shouldUnlock = depTasks.every((d: any) => d.status === 'DONE');
    }

    if (shouldUnlock && task.status === 'LOCKED') {
      updates.push({ id: task.id, newStatus: 'PENDING' });
    } else if (!shouldUnlock && (task.status === 'READY' || task.status === 'PENDING')) {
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

    const initialStatus = 'LOCKED';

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
      await pool.query(`UPDATE house_tasks SET template_step_id = NULL WHERE template_step_id IN (SELECT id FROM template_steps WHERE template_id = $1)`, [req.params.id]);
      await pool.query(`UPDATE houses SET template_id = NULL WHERE template_id = $1`, [req.params.id]);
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
      const { rows: phases } = await pool.query(`SELECT * FROM house_phases WHERE house_id = $1 ORDER BY phase_name`, [req.params.id]);
      res.json({ ...houses[0], tasks, phases });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.put("/api/timeline/houses/:houseId/phases/:phaseName", async (req: Request, res: Response) => {
    try {
      const { houseId, phaseName } = req.params;
      const { start_date, end_date } = req.body;
      const { rows } = await pool.query(
        `INSERT INTO house_phases (house_id, phase_name, start_date, end_date)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (house_id, phase_name)
         DO UPDATE SET start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date
         RETURNING *`,
        [houseId, decodeURIComponent(phaseName as string), start_date || null, end_date || null]
      );
      res.json(rows[0]);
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
      const validStatuses = ['LOCKED', 'READY', 'IN_PROGRESS', 'DONE', 'BLOCKED', 'CANCELED', 'PENDING'];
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

      if (status === 'DONE' || oldStatus === 'DONE' || status === 'LOCKED' || oldStatus === 'LOCKED') {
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

  // === TEMPLATE STEPS CRUD ===

  app.put("/api/timeline/templates/:id", async (req: Request, res: Response) => {
    try {
      const { name, description } = req.body;
      const updates: string[] = [];
      const values: any[] = [];
      let idx = 1;
      if (name) { updates.push(`name = $${idx++}`); values.push(name); }
      if (description !== undefined) { updates.push(`description = $${idx++}`); values.push(description); }
      updates.push(`updated_at = NOW()`);
      if (updates.length <= 1) return res.status(400).json({ error: "No fields to update" });
      values.push(req.params.id);
      const { rows } = await pool.query(
        `UPDATE templates SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
        values
      );
      if (rows.length === 0) return res.status(404).json({ error: "Template not found" });
      res.json(rows[0]);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/timeline/templates/:id/steps", async (req: Request, res: Response) => {
    try {
      const templateId = req.params.id;
      const s = req.body;
      if (!s.title) return res.status(400).json({ error: "Title is required" });
      const stepCode = s.step_code || s.title.toUpperCase().replace(/[^A-Z0-9]/g, '_').substring(0, 30) + '_' + Date.now().toString(36);
      const { rows: maxOrder } = await pool.query(`SELECT COALESCE(MAX(sort_order), 0) + 1 as next_order FROM template_steps WHERE template_id = $1`, [templateId]);
      const { rows } = await pool.query(
        `INSERT INTO template_steps (template_id, step_code, phase, title, default_duration_days, step_type, trade, dependency_codes, unlock_rule, notes, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
        [templateId, stepCode, s.phase || '', s.title, s.default_duration_days || 1, s.step_type || 'WORK', s.trade || '', s.dependency_codes || [], s.unlock_rule || 'ALL_DEPENDENCIES_DONE', s.notes || '', s.sort_order ?? maxOrder[0].next_order]
      );
      res.json(rows[0]);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.put("/api/timeline/steps/:id", async (req: Request, res: Response) => {
    try {
      const s = req.body;
      const fields: string[] = [];
      const values: any[] = [];
      let idx = 1;
      if (s.phase !== undefined) { fields.push(`phase = $${idx++}`); values.push(s.phase); }
      if (s.title !== undefined) { fields.push(`title = $${idx++}`); values.push(s.title); }
      if (s.default_duration_days !== undefined) { fields.push(`default_duration_days = $${idx++}`); values.push(s.default_duration_days); }
      if (s.step_type !== undefined) { fields.push(`step_type = $${idx++}`); values.push(s.step_type); }
      if (s.trade !== undefined) { fields.push(`trade = $${idx++}`); values.push(s.trade); }
      if (s.dependency_codes !== undefined) { fields.push(`dependency_codes = $${idx++}`); values.push(s.dependency_codes); }
      if (s.unlock_rule !== undefined) { fields.push(`unlock_rule = $${idx++}`); values.push(s.unlock_rule); }
      if (s.notes !== undefined) { fields.push(`notes = $${idx++}`); values.push(s.notes); }
      if (s.sort_order !== undefined) { fields.push(`sort_order = $${idx++}`); values.push(s.sort_order); }
      if (fields.length === 0) return res.status(400).json({ error: "No fields to update" });
      values.push(req.params.id);
      const { rows } = await pool.query(
        `UPDATE template_steps SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
        values
      );
      if (rows.length === 0) return res.status(404).json({ error: "Step not found" });
      res.json(rows[0]);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete("/api/timeline/steps/:id", async (req: Request, res: Response) => {
    try {
      await pool.query(`DELETE FROM template_steps WHERE id = $1`, [req.params.id]);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // === PDF EXPORT ===

  app.get("/api/timeline/daily/pdf", async (req: Request, res: Response) => {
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

      if (start_date) { query += ` AND ht.planned_start >= $${idx++}`; values.push(start_date); }
      if (end_date) { query += ` AND ht.planned_start <= $${idx++}`; values.push(end_date); }
      if (county) { query += ` AND h.county ILIKE $${idx++}`; values.push(`%${county}%`); }
      if (trade) { query += ` AND ht.trade ILIKE $${idx++}`; values.push(`%${trade}%`); }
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

      const dateKeys = Object.keys(grouped).sort();
      const startLabel = start_date || 'All';
      const endLabel = end_date || 'All';

      let html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Daily Schedule</title>
<style>
@page { size: A4; margin: 20mm 15mm; }
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 11pt; color: #000; line-height: 1.4; }
.header { border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 16px; }
.header h1 { font-size: 16pt; font-weight: bold; }
.header p { font-size: 9pt; color: #444; margin-top: 2px; }
.day-section { margin-bottom: 14px; page-break-inside: avoid; }
.day-header { font-size: 12pt; font-weight: bold; background: #f0f0f0; padding: 4px 8px; margin-bottom: 4px; border-left: 3px solid #000; }
.task-row { padding: 3px 8px 3px 16px; font-size: 10pt; border-bottom: 1px solid #eee; display: flex; }
.task-house { font-weight: bold; min-width: 180px; display: inline-block; }
.task-title { flex: 1; }
.task-trade { color: #555; min-width: 100px; display: inline-block; text-align: right; }
.task-status { font-weight: bold; min-width: 90px; display: inline-block; text-align: right; }
.summary { margin-top: 20px; font-size: 9pt; color: #666; border-top: 1px solid #ccc; padding-top: 6px; }
</style></head><body>
<div class="header">
  <h1>Daily Schedule</h1>
  <p>${startLabel} to ${endLabel} | ${rows.length} tasks</p>
</div>`;

      for (const dateKey of dateKeys) {
        const d = dateKey === 'Unscheduled' ? 'Unscheduled' : new Date(dateKey + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
        html += `<div class="day-section"><div class="day-header">${d}</div>`;
        for (const task of grouped[dateKey]) {
          const shortAddr = task.house_address.length > 25 ? task.house_address.substring(0, 25) + '...' : task.house_address;
          html += `<div class="task-row"><span class="task-house">${shortAddr}</span> <span class="task-title">${task.title}</span> <span class="task-trade">${task.trade || ''}</span> <span class="task-status">[${task.status}]</span></div>`;
        }
        html += `</div>`;
      }

      html += `<div class="summary">Generated ${new Date().toLocaleString('en-US')} | Total: ${rows.length} tasks across ${new Set(rows.map((r: any) => r.house_id)).size} properties</div>`;
      html += `</body></html>`;

      res.setHeader('Content-Type', 'text/html');
      res.setHeader('Content-Disposition', `inline; filename="daily-schedule-${startLabel}-${endLabel}.html"`);
      res.send(html);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // === TEMPLATE IMPORTER ===

  function getPhaseForStep(stepNum: number): string {
    if (stepNum >= 1 && stepNum <= 5) return 'Pre-Construction';
    if (stepNum >= 6 && stepNum <= 11) return 'Underground / Utilities';
    if (stepNum >= 12 && stepNum <= 19) return 'CMU / Slab Prep';
    if (stepNum >= 20 && stepNum <= 22) return 'Truss/Lumber/Windows Purchases';
    if (stepNum >= 23 && stepNum <= 32) return 'Block / Lintel';
    if (stepNum >= 33 && stepNum <= 45) return 'Framing / Dry-In';
    if (stepNum >= 46 && stepNum <= 52) return 'Roughs / Inspections';
    if (stepNum >= 53 && stepNum <= 57) return 'Insulation / Lathe / Stucco';
    if (stepNum >= 58 && stepNum <= 62) return 'Drywall';
    if (stepNum >= 63 && stepNum <= 65) return 'Paint / Trim';
    if (stepNum >= 66 && stepNum <= 71) return 'Flooring';
    if (stepNum >= 72 && stepNum <= 84) return 'Interiors';
    if (stepNum >= 85 && stepNum <= 93) return 'Driveway / Final Grading / Final';
    return 'General';
  }

  function detectStepType(title: string): string {
    const lower = title.toLowerCase();
    if (lower.includes('inspection')) return 'INSPECTION';
    if (lower.includes('purchase') || lower.includes('arrival')) return 'DELIVERY';
    if (lower.includes('schedule')) return 'WORK';
    return 'WORK';
  }

  app.post("/api/timeline/templates/import", async (req: Request, res: Response) => {
    try {
      const { name, text } = req.body;
      if (!name) return res.status(400).json({ error: "Template name is required" });
      if (!text) return res.status(400).json({ error: "Step text is required" });

      const lines = text.split('\n').map((l: string) => l.trim()).filter((l: string) => l.length > 0);
      const parsedSteps: { num: number; title: string }[] = [];
      for (const line of lines) {
        const match = line.match(/^(\d+)\s+(.+)$/);
        if (match) {
          parsedSteps.push({ num: parseInt(match[1]), title: match[2].trim() });
        }
      }

      if (parsedSteps.length === 0) return res.status(400).json({ error: "No valid steps found. Format: '1 Step Title'" });

      const { rows: templateRows } = await pool.query(
        `INSERT INTO templates (name, description) VALUES ($1, $2) RETURNING *`,
        [name, `Imported template with ${parsedSteps.length} steps`]
      );
      const templateId = templateRows[0].id;

      for (let i = 0; i < parsedSteps.length; i++) {
        const s = parsedSteps[i];
        const stepCode = `STEP_${String(s.num).padStart(3, '0')}`;
        const phase = getPhaseForStep(s.num);
        const stepType = detectStepType(s.title);
        const deps = i > 0 ? [`STEP_${String(parsedSteps[i - 1].num).padStart(3, '0')}`] : [];

        await pool.query(
          `INSERT INTO template_steps (template_id, step_code, phase, title, default_duration_days, step_type, trade, dependency_codes, unlock_rule, notes, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [templateId, stepCode, phase, s.title, 1, stepType, '', deps, 'ALL_DEPENDENCIES_DONE', '', s.num]
        );
      }

      const { rows: steps } = await pool.query(`SELECT * FROM template_steps WHERE template_id = $1 ORDER BY sort_order`, [templateId]);
      res.json({ ...templateRows[0], steps, step_count: steps.length });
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

      const stepText = `1 Permit Box
2 Pad Build
3 Compact Test
4 Portable Toilet
5 Rail Pad
6 Underground sewer Labor
7 Underground electrical Labor
8 Underground Plumbing Inspection
9 Underground electrical Inspection
10 Toho Sewer Tap Inspection
11 County Sewer Tap Inspection
12 CMU Purchase
13 CMU Material Arrival
14 CMU Installation
15 Slab Labor
16 Slab Inspection
17 Slab Concrete Schedule
18 Slab Pump Schedule
19 Slab pouring
20 Truss Purchase
21 Lumber Purchase
22 Windows/Exterior Doors Purchase
23 Block Purchase
24 Block Grading
25 Block Arrival
26 Block Labor
27 Block Pick up
28 Lintel Inspection
29 Lintel Straps & J-bolts Purchase
30 Lintel Straps & J-bolts Mark
31 Lintel Concrete Schedule
32 Lintel Pump Schedule
33 Truss Arrival
34 Lumber Arrival
35 Framing Labor
36 Windows/Exterior Doors Arrival
37 Windows/Exterior Doors Labor
38 Roofing Purchase
39 Roofing Arrival
40 Roofing Labor
41 Roof Sheathing Inspection
42 Wall Sheathing Inspection
43 Roofing Paper Installation
44 Roof Dry In Inspection
45 Shingle Roofing Labor
46 Rough Plumbing Labor
47 Rough Electrical Labor
48 Rough Mechanical Labor
49 Rough Plumbing Inspection
50 Rough Electrical Inspection
51 Rough Mechanical Inspection
52 Rough Framing Inspection
53 Batt Insulation Labor
54 Insulation Inspection
55 Lathe Labor
56 Lathe Inspection
57 Stucco Labor
58 Garage Door Installation
59 Drywall Purchase
60 Drywall Arrival
61 Drywall Labor
62 Drywall Repair
63 Paint Interior & Exterior Labor
64 HVAC Trim
65 Electrical Trim
66 Vinyl Purchase
67 Vinyl Arrival
68 Tile Purchase
69 Tile Arrival
70 Vinyl Labor
71 Tile Labor
72 Interior door and Baseboard Purchase
73 Cabinets Measurement
74 Cabinets Purchase
75 Cabinets Arrival
76 Cabinets Installation
77 Countertop Measurement
78 Countertop Purchase
79 Countertop Installation
80 Plumbing Trim
81 House Number Installation
82 Pre-Power Inspection
83 Interior door and Baseboard Arrival
84 Interior door and Baseboard Installation
85 Driveway Preliminary Inspection
86 Driveway Rail
87 Pipe Purchase & Installation
88 Driveway Pre Pour Inspection
89 Driveway Concrete Schedule
90 Driveway Pump Schedule
91 Final Grading Service
92 Final Grading Inspection
93 Final Inspection`;

      const lines = stepText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      const parsedSteps: { num: number; title: string }[] = [];
      for (const line of lines) {
        const match = line.match(/^(\d+)\s+(.+)$/);
        if (match) {
          parsedSteps.push({ num: parseInt(match[1]), title: match[2].trim() });
        }
      }

      const { rows: templateRows } = await pool.query(
        `INSERT INTO templates (name, description) VALUES ($1, $2) RETURNING *`,
        ['Master Build Template (93 Steps)', 'Complete residential construction template covering all phases from permits through final inspection']
      );
      const templateId = templateRows[0].id;

      for (let i = 0; i < parsedSteps.length; i++) {
        const s = parsedSteps[i];
        const stepCode = `STEP_${String(s.num).padStart(3, '0')}`;
        const phase = getPhaseForStep(s.num);
        const stepType = detectStepType(s.title);
        const deps = i > 0 ? [`STEP_${String(parsedSteps[i - 1].num).padStart(3, '0')}`] : [];

        await pool.query(
          `INSERT INTO template_steps (template_id, step_code, phase, title, default_duration_days, step_type, trade, dependency_codes, unlock_rule, notes, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [templateId, stepCode, phase, s.title, 1, stepType, '', deps, 'ALL_DEPENDENCIES_DONE', '', s.num]
        );
      }

      res.json({ message: "Seed data created successfully", templateId, stepCount: parsedSteps.length });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });
}
