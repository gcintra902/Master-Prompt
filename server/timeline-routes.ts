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

  // === SEED DATA ===

  app.post("/api/timeline/seed", async (_req: Request, res: Response) => {
    try {
      const { rows: existing } = await pool.query(`SELECT COUNT(*) as cnt FROM templates`);
      if (parseInt(existing[0].cnt) > 0) {
        return res.json({ message: "Seed data already exists" });
      }

      const { rows: templateRows } = await pool.query(
        `INSERT INTO templates (name, description) VALUES ($1, $2) RETURNING *`,
        ['Standard Residential Build', 'Complete 93-step residential construction template from permits through final inspection']
      );
      const templateId = templateRows[0].id;

      const seedSteps: { code: string; phase: string; title: string; dur: number; type: string; trade: string; deps: string[] }[] = [
        { code: 'PERMIT_BOX', phase: 'Pre-Construction', title: 'Permit Box', dur: 1, type: 'WORK', trade: 'Admin', deps: [] },
        { code: 'PAD_BUILD', phase: 'Site Work', title: 'Pad Build', dur: 2, type: 'WORK', trade: 'Excavation', deps: ['PERMIT_BOX'] },
        { code: 'COMPACT_TEST', phase: 'Site Work', title: 'Compact Test', dur: 1, type: 'INSPECTION', trade: 'Testing', deps: ['PAD_BUILD'] },
        { code: 'PORTABLE_TOILET', phase: 'Site Work', title: 'Portable Toilet', dur: 0.5, type: 'DELIVERY', trade: 'General', deps: ['PERMIT_BOX'] },
        { code: 'RAIL_PAD', phase: 'Site Work', title: 'Rail Pad', dur: 1, type: 'WORK', trade: 'Excavation', deps: ['COMPACT_TEST'] },
        { code: 'UG_SEWER_LABOR', phase: 'Underground', title: 'Underground Sewer Labor', dur: 2, type: 'WORK', trade: 'Plumbing', deps: ['RAIL_PAD'] },
        { code: 'UG_ELEC_LABOR', phase: 'Underground', title: 'Underground Electrical Labor', dur: 2, type: 'WORK', trade: 'Electrical', deps: ['RAIL_PAD'] },
        { code: 'UG_PLUMB_INSP', phase: 'Underground', title: 'Underground Plumbing Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['UG_SEWER_LABOR'] },
        { code: 'UG_ELEC_INSP', phase: 'Underground', title: 'Underground Electrical Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['UG_ELEC_LABOR'] },
        { code: 'TOHO_SEWER_TAP', phase: 'Underground', title: 'Toho Sewer Tap Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['UG_PLUMB_INSP'] },
        { code: 'COUNTY_SEWER_TAP', phase: 'Underground', title: 'County Sewer Tap Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['UG_PLUMB_INSP'] },
        { code: 'CMU_PURCHASE', phase: 'Foundation', title: 'CMU Purchase', dur: 1, type: 'DELIVERY', trade: 'Purchasing', deps: ['COMPACT_TEST'] },
        { code: 'CMU_ARRIVAL', phase: 'Foundation', title: 'CMU Material Arrival', dur: 2, type: 'DELIVERY', trade: 'Purchasing', deps: ['CMU_PURCHASE'] },
        { code: 'CMU_INSTALL', phase: 'Foundation', title: 'CMU Installation', dur: 3, type: 'WORK', trade: 'Masonry', deps: ['CMU_ARRIVAL', 'UG_PLUMB_INSP', 'UG_ELEC_INSP'] },
        { code: 'SLAB_LABOR', phase: 'Foundation', title: 'Slab Labor', dur: 2, type: 'WORK', trade: 'Concrete', deps: ['CMU_INSTALL'] },
        { code: 'SLAB_INSP', phase: 'Foundation', title: 'Slab Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['SLAB_LABOR'] },
        { code: 'SLAB_CONCRETE_SCHED', phase: 'Foundation', title: 'Slab Concrete Schedule', dur: 1, type: 'WORK', trade: 'Concrete', deps: ['SLAB_INSP'] },
        { code: 'SLAB_PUMP_SCHED', phase: 'Foundation', title: 'Slab Pump Schedule', dur: 1, type: 'WORK', trade: 'Concrete', deps: ['SLAB_INSP'] },
        { code: 'SLAB_POUR', phase: 'Foundation', title: 'Slab Pouring', dur: 1, type: 'WORK', trade: 'Concrete', deps: ['SLAB_CONCRETE_SCHED', 'SLAB_PUMP_SCHED'] },
        { code: 'TRUSS_PURCHASE', phase: 'Framing', title: 'Truss Purchase', dur: 1, type: 'DELIVERY', trade: 'Purchasing', deps: ['SLAB_POUR'] },
        { code: 'LUMBER_PURCHASE', phase: 'Framing', title: 'Lumber Purchase', dur: 1, type: 'DELIVERY', trade: 'Purchasing', deps: ['SLAB_POUR'] },
        { code: 'WIN_DOOR_PURCHASE', phase: 'Framing', title: 'Windows/Exterior Doors Purchase', dur: 1, type: 'DELIVERY', trade: 'Purchasing', deps: ['SLAB_POUR'] },
        { code: 'BLOCK_PURCHASE', phase: 'Block', title: 'Block Purchase', dur: 1, type: 'DELIVERY', trade: 'Purchasing', deps: ['SLAB_POUR'] },
        { code: 'BLOCK_GRADING', phase: 'Block', title: 'Block Grading', dur: 1, type: 'WORK', trade: 'Masonry', deps: ['BLOCK_PURCHASE'] },
        { code: 'BLOCK_ARRIVAL', phase: 'Block', title: 'Block Arrival', dur: 2, type: 'DELIVERY', trade: 'Purchasing', deps: ['BLOCK_GRADING'] },
        { code: 'BLOCK_LABOR', phase: 'Block', title: 'Block Labor', dur: 3, type: 'WORK', trade: 'Masonry', deps: ['BLOCK_ARRIVAL'] },
        { code: 'BLOCK_PICKUP', phase: 'Block', title: 'Block Pick Up', dur: 0.5, type: 'WORK', trade: 'Masonry', deps: ['BLOCK_LABOR'] },
        { code: 'LINTEL_INSP', phase: 'Block', title: 'Lintel Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['BLOCK_LABOR'] },
        { code: 'LINTEL_STRAPS_PURCHASE', phase: 'Block', title: 'Lintel Straps & J-bolts Purchase', dur: 1, type: 'DELIVERY', trade: 'Purchasing', deps: ['LINTEL_INSP'] },
        { code: 'LINTEL_STRAPS_MARK', phase: 'Block', title: 'Lintel Straps & J-bolts Mark', dur: 1, type: 'WORK', trade: 'Masonry', deps: ['LINTEL_STRAPS_PURCHASE'] },
        { code: 'LINTEL_CONCRETE_SCHED', phase: 'Block', title: 'Lintel Concrete Schedule', dur: 1, type: 'WORK', trade: 'Concrete', deps: ['LINTEL_STRAPS_MARK'] },
        { code: 'LINTEL_PUMP_SCHED', phase: 'Block', title: 'Lintel Pump Schedule', dur: 1, type: 'WORK', trade: 'Concrete', deps: ['LINTEL_STRAPS_MARK'] },
        { code: 'TRUSS_ARRIVAL', phase: 'Framing', title: 'Truss Arrival', dur: 5, type: 'DELIVERY', trade: 'Purchasing', deps: ['TRUSS_PURCHASE'] },
        { code: 'LUMBER_ARRIVAL', phase: 'Framing', title: 'Lumber Arrival', dur: 3, type: 'DELIVERY', trade: 'Purchasing', deps: ['LUMBER_PURCHASE'] },
        { code: 'FRAMING_LABOR', phase: 'Framing', title: 'Framing Labor', dur: 7, type: 'WORK', trade: 'Framing', deps: ['TRUSS_ARRIVAL', 'LUMBER_ARRIVAL', 'LINTEL_CONCRETE_SCHED'] },
        { code: 'WIN_DOOR_ARRIVAL', phase: 'Framing', title: 'Windows/Exterior Doors Arrival', dur: 5, type: 'DELIVERY', trade: 'Purchasing', deps: ['WIN_DOOR_PURCHASE'] },
        { code: 'WIN_DOOR_LABOR', phase: 'Framing', title: 'Windows/Exterior Doors Labor', dur: 2, type: 'WORK', trade: 'Framing', deps: ['WIN_DOOR_ARRIVAL', 'FRAMING_LABOR'] },
        { code: 'ROOFING_PURCHASE', phase: 'Roofing', title: 'Roofing Purchase', dur: 1, type: 'DELIVERY', trade: 'Purchasing', deps: ['FRAMING_LABOR'] },
        { code: 'ROOFING_ARRIVAL', phase: 'Roofing', title: 'Roofing Arrival', dur: 3, type: 'DELIVERY', trade: 'Purchasing', deps: ['ROOFING_PURCHASE'] },
        { code: 'ROOFING_LABOR', phase: 'Roofing', title: 'Roofing Labor', dur: 3, type: 'WORK', trade: 'Roofing', deps: ['ROOFING_ARRIVAL'] },
        { code: 'ROOF_SHEATHING_INSP', phase: 'Roofing', title: 'Roof Sheathing Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['ROOFING_LABOR'] },
        { code: 'WALL_SHEATHING_INSP', phase: 'Roofing', title: 'Wall Sheathing Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['WIN_DOOR_LABOR'] },
        { code: 'ROOFING_PAPER', phase: 'Roofing', title: 'Roofing Paper Installation', dur: 1, type: 'WORK', trade: 'Roofing', deps: ['ROOF_SHEATHING_INSP'] },
        { code: 'ROOF_DRY_IN_INSP', phase: 'Roofing', title: 'Roof Dry In Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['ROOFING_PAPER'] },
        { code: 'SHINGLE_LABOR', phase: 'Roofing', title: 'Shingle Roofing Labor', dur: 2, type: 'WORK', trade: 'Roofing', deps: ['ROOF_DRY_IN_INSP'] },
        { code: 'ROUGH_PLUMB_LABOR', phase: 'Rough-Ins', title: 'Rough Plumbing Labor', dur: 3, type: 'WORK', trade: 'Plumbing', deps: ['ROOF_DRY_IN_INSP'] },
        { code: 'ROUGH_ELEC_LABOR', phase: 'Rough-Ins', title: 'Rough Electrical Labor', dur: 3, type: 'WORK', trade: 'Electrical', deps: ['ROOF_DRY_IN_INSP'] },
        { code: 'ROUGH_MECH_LABOR', phase: 'Rough-Ins', title: 'Rough Mechanical Labor', dur: 3, type: 'WORK', trade: 'HVAC', deps: ['ROOF_DRY_IN_INSP'] },
        { code: 'ROUGH_PLUMB_INSP', phase: 'Rough-Ins', title: 'Rough Plumbing Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['ROUGH_PLUMB_LABOR'] },
        { code: 'ROUGH_ELEC_INSP', phase: 'Rough-Ins', title: 'Rough Electrical Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['ROUGH_ELEC_LABOR'] },
        { code: 'ROUGH_MECH_INSP', phase: 'Rough-Ins', title: 'Rough Mechanical Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['ROUGH_MECH_LABOR'] },
        { code: 'ROUGH_FRAME_INSP', phase: 'Rough-Ins', title: 'Rough Framing Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['ROUGH_PLUMB_INSP', 'ROUGH_ELEC_INSP', 'ROUGH_MECH_INSP'] },
        { code: 'BATT_INSULATION', phase: 'Insulation', title: 'Batt Insulation Labor', dur: 2, type: 'WORK', trade: 'Insulation', deps: ['ROUGH_FRAME_INSP'] },
        { code: 'INSULATION_INSP', phase: 'Insulation', title: 'Insulation Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['BATT_INSULATION'] },
        { code: 'LATHE_LABOR', phase: 'Exterior', title: 'Lathe Labor', dur: 2, type: 'WORK', trade: 'Stucco', deps: ['WALL_SHEATHING_INSP'] },
        { code: 'LATHE_INSP', phase: 'Exterior', title: 'Lathe Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['LATHE_LABOR'] },
        { code: 'STUCCO_LABOR', phase: 'Exterior', title: 'Stucco Labor', dur: 3, type: 'WORK', trade: 'Stucco', deps: ['LATHE_INSP'] },
        { code: 'GARAGE_DOOR', phase: 'Exterior', title: 'Garage Door Installation', dur: 1, type: 'WORK', trade: 'Garage Door', deps: ['STUCCO_LABOR'] },
        { code: 'DRYWALL_PURCHASE', phase: 'Drywall', title: 'Drywall Purchase', dur: 1, type: 'DELIVERY', trade: 'Purchasing', deps: ['INSULATION_INSP'] },
        { code: 'DRYWALL_ARRIVAL', phase: 'Drywall', title: 'Drywall Arrival', dur: 2, type: 'DELIVERY', trade: 'Purchasing', deps: ['DRYWALL_PURCHASE'] },
        { code: 'DRYWALL_LABOR', phase: 'Drywall', title: 'Drywall Labor', dur: 5, type: 'WORK', trade: 'Drywall', deps: ['DRYWALL_ARRIVAL'] },
        { code: 'DRYWALL_REPAIR', phase: 'Drywall', title: 'Drywall Repair', dur: 1, type: 'WORK', trade: 'Drywall', deps: ['DRYWALL_LABOR'] },
        { code: 'PAINT_LABOR', phase: 'Interior Finish', title: 'Paint Interior & Exterior Labor', dur: 4, type: 'WORK', trade: 'Painting', deps: ['DRYWALL_REPAIR'] },
        { code: 'HVAC_TRIM', phase: 'Interior Finish', title: 'HVAC Trim', dur: 1, type: 'WORK', trade: 'HVAC', deps: ['PAINT_LABOR'] },
        { code: 'ELEC_TRIM', phase: 'Interior Finish', title: 'Electrical Trim', dur: 1, type: 'WORK', trade: 'Electrical', deps: ['PAINT_LABOR'] },
        { code: 'VINYL_PURCHASE', phase: 'Flooring', title: 'Vinyl Purchase', dur: 1, type: 'DELIVERY', trade: 'Purchasing', deps: ['PAINT_LABOR'] },
        { code: 'VINYL_ARRIVAL', phase: 'Flooring', title: 'Vinyl Arrival', dur: 3, type: 'DELIVERY', trade: 'Purchasing', deps: ['VINYL_PURCHASE'] },
        { code: 'TILE_PURCHASE', phase: 'Flooring', title: 'Tile Purchase', dur: 1, type: 'DELIVERY', trade: 'Purchasing', deps: ['PAINT_LABOR'] },
        { code: 'TILE_ARRIVAL', phase: 'Flooring', title: 'Tile Arrival', dur: 3, type: 'DELIVERY', trade: 'Purchasing', deps: ['TILE_PURCHASE'] },
        { code: 'VINYL_LABOR', phase: 'Flooring', title: 'Vinyl Labor', dur: 2, type: 'WORK', trade: 'Flooring', deps: ['VINYL_ARRIVAL'] },
        { code: 'TILE_LABOR', phase: 'Flooring', title: 'Tile Labor', dur: 3, type: 'WORK', trade: 'Tile', deps: ['TILE_ARRIVAL'] },
        { code: 'INT_DOOR_PURCHASE', phase: 'Trim & Doors', title: 'Interior Door and Baseboard Purchase', dur: 1, type: 'DELIVERY', trade: 'Purchasing', deps: ['PAINT_LABOR'] },
        { code: 'CABINETS_MEASURE', phase: 'Cabinets', title: 'Cabinets Measurement', dur: 1, type: 'WORK', trade: 'Cabinets', deps: ['DRYWALL_LABOR'] },
        { code: 'CABINETS_PURCHASE', phase: 'Cabinets', title: 'Cabinets Purchase', dur: 1, type: 'DELIVERY', trade: 'Purchasing', deps: ['CABINETS_MEASURE'] },
        { code: 'CABINETS_ARRIVAL', phase: 'Cabinets', title: 'Cabinets Arrival', dur: 5, type: 'DELIVERY', trade: 'Purchasing', deps: ['CABINETS_PURCHASE'] },
        { code: 'CABINETS_INSTALL', phase: 'Cabinets', title: 'Cabinets Installation', dur: 2, type: 'WORK', trade: 'Cabinets', deps: ['CABINETS_ARRIVAL', 'PAINT_LABOR'] },
        { code: 'COUNTER_MEASURE', phase: 'Countertops', title: 'Countertop Measurement', dur: 1, type: 'WORK', trade: 'Countertops', deps: ['CABINETS_INSTALL'] },
        { code: 'COUNTER_PURCHASE', phase: 'Countertops', title: 'Countertop Purchase', dur: 1, type: 'DELIVERY', trade: 'Purchasing', deps: ['COUNTER_MEASURE'] },
        { code: 'COUNTER_INSTALL', phase: 'Countertops', title: 'Countertop Installation', dur: 1, type: 'WORK', trade: 'Countertops', deps: ['COUNTER_PURCHASE'] },
        { code: 'PLUMB_TRIM', phase: 'Interior Finish', title: 'Plumbing Trim', dur: 1, type: 'WORK', trade: 'Plumbing', deps: ['COUNTER_INSTALL'] },
        { code: 'HOUSE_NUMBER', phase: 'Interior Finish', title: 'House Number Installation', dur: 0.5, type: 'WORK', trade: 'General', deps: ['PAINT_LABOR'] },
        { code: 'PRE_POWER_INSP', phase: 'Interior Finish', title: 'Pre-Power Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['ELEC_TRIM'] },
        { code: 'INT_DOOR_ARRIVAL', phase: 'Trim & Doors', title: 'Interior Door and Baseboard Arrival', dur: 5, type: 'DELIVERY', trade: 'Purchasing', deps: ['INT_DOOR_PURCHASE'] },
        { code: 'INT_DOOR_INSTALL', phase: 'Trim & Doors', title: 'Interior Door and Baseboard Installation', dur: 2, type: 'WORK', trade: 'Trim', deps: ['INT_DOOR_ARRIVAL'] },
        { code: 'DRIVEWAY_PRELIM_INSP', phase: 'Driveway', title: 'Driveway Preliminary Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['STUCCO_LABOR'] },
        { code: 'DRIVEWAY_RAIL', phase: 'Driveway', title: 'Driveway Rail', dur: 1, type: 'WORK', trade: 'Concrete', deps: ['DRIVEWAY_PRELIM_INSP'] },
        { code: 'PIPE_PURCHASE_INSTALL', phase: 'Driveway', title: 'Pipe Purchase & Installation', dur: 1, type: 'WORK', trade: 'Plumbing', deps: ['DRIVEWAY_RAIL'] },
        { code: 'DRIVEWAY_PRE_POUR_INSP', phase: 'Driveway', title: 'Driveway Pre Pour Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['PIPE_PURCHASE_INSTALL'] },
        { code: 'DRIVEWAY_CONCRETE_SCHED', phase: 'Driveway', title: 'Driveway Concrete Schedule', dur: 1, type: 'WORK', trade: 'Concrete', deps: ['DRIVEWAY_PRE_POUR_INSP'] },
        { code: 'DRIVEWAY_PUMP_SCHED', phase: 'Driveway', title: 'Driveway Pump Schedule', dur: 1, type: 'WORK', trade: 'Concrete', deps: ['DRIVEWAY_PRE_POUR_INSP'] },
        { code: 'FINAL_GRADING', phase: 'Closeout', title: 'Final Grading Service', dur: 1, type: 'WORK', trade: 'Excavation', deps: ['DRIVEWAY_CONCRETE_SCHED'] },
        { code: 'FINAL_GRADING_INSP', phase: 'Closeout', title: 'Final Grading Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['FINAL_GRADING'] },
        { code: 'FINAL_INSP', phase: 'Closeout', title: 'Final Inspection', dur: 1, type: 'INSPECTION', trade: 'Inspector', deps: ['FINAL_GRADING_INSP', 'PLUMB_TRIM', 'INT_DOOR_INSTALL', 'VINYL_LABOR', 'TILE_LABOR', 'PRE_POWER_INSP', 'COUNTER_INSTALL'] },
      ];

      for (let i = 0; i < seedSteps.length; i++) {
        const s = seedSteps[i];
        await pool.query(
          `INSERT INTO template_steps (template_id, step_code, phase, title, default_duration_days, step_type, trade, dependency_codes, unlock_rule, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [templateId, s.code, s.phase, s.title, s.dur, s.type, s.trade, s.deps, 'ALL_DEPENDENCIES_DONE', i + 1]
        );
      }

      const today = new Date();
      const house1Start = new Date(today);
      house1Start.setDate(house1Start.getDate() - 10);
      const house2Start = new Date(today);
      house2Start.setDate(house2Start.getDate() - 3);

      const { rows: h1 } = await pool.query(
        `INSERT INTO houses (address, lot_or_job_id, county, start_date, template_id, notes) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        ['142 Oakwood Drive', 'LOT-001', 'Osceola County', house1Start.toISOString().split('T')[0], templateId, 'Phase 1 development - priority build']
      );
      await cloneTemplateToHouse(h1[0].id, templateId, house1Start.toISOString().split('T')[0]);

      const { rows: h2 } = await pool.query(
        `INSERT INTO houses (address, lot_or_job_id, county, start_date, template_id, notes) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        ['89 Maple Court', 'LOT-002', 'Orange County', house2Start.toISOString().split('T')[0], templateId, 'Standard residential build']
      );
      await cloneTemplateToHouse(h2[0].id, templateId, house2Start.toISOString().split('T')[0]);

      res.json({ message: "Seed data created successfully", templateId, houses: [h1[0].id, h2[0].id] });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });
}
