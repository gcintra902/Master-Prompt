import type { Express } from "express";
import { createServer, type Server } from "node:http";
import OpenAI from "openai";
import { registerTimelineRoutes } from "./timeline-routes";
import { registerBasicTimelineRoutes } from "./basic-timeline-routes";

const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});

export async function registerRoutes(app: Express): Promise<Server> {
  app.post("/api/generate-plan", async (req, res) => {
    try {
      const { revenueGoal, objectives, deadlines, bottlenecks, events, teamMembers } = req.body;

      if (!revenueGoal || !objectives || !teamMembers) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      const teamList = teamMembers.map((m: { name: string; role: string }) => `${m.name} (${m.role})`).join(", ");

      const prompt = `You are an AI Executive Planner for small teams. Based on the following weekly input, create a structured execution plan.

WEEKLY INPUT:
- Revenue Goal: ${revenueGoal}
- Key Objectives: ${objectives.filter((o: string) => o.trim()).join("; ")}
- Deadlines: ${deadlines.filter((d: string) => d.trim()).join("; ") || "None specified"}
- Current Bottlenecks: ${bottlenecks.filter((b: string) => b.trim()).join("; ") || "None specified"}
- Upcoming Events: ${events.filter((e: string) => e.trim()).join("; ") || "None specified"}
- Team Members: ${teamList}

INSTRUCTIONS:
1. Create exactly 3 top company priorities for this week
2. For each priority, provide a clear outcome statement and brief reasoning
3. Break each priority into 2-4 actionable tasks
4. Assign each task to the most suitable team member from the list
5. Suggest realistic due dates within the current week (use dates from today through 7 days ahead)
6. Label each task priority as High, Medium, or Low

Your tone should be friendly but professional. Explain reasoning briefly.

Respond ONLY with valid JSON in this exact format:
{
  "priorities": [
    {
      "id": "p1",
      "title": "Priority title",
      "outcome": "Clear expected outcome statement",
      "reasoning": "Brief explanation of why this is prioritized",
      "tasks": [
        {
          "id": "t1",
          "title": "Task title",
          "description": "Brief task description",
          "assignedTo": "Team member name exactly as provided",
          "assignedToId": "Team member ID",
          "priority": "High",
          "dueDate": "YYYY-MM-DD",
          "priorityGroupId": "p1"
        }
      ]
    }
  ]
}`;

      const today = new Date();
      const weekDates = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(today);
        d.setDate(d.getDate() + i);
        return d.toISOString().split('T')[0];
      });

      const completion = await openai.chat.completions.create({
        model: "gpt-5-mini",
        messages: [
          {
            role: "system",
            content: `You are a business execution planning AI. Today is ${today.toISOString().split('T')[0]}. Available dates for this week: ${weekDates.join(", ")}. Team member IDs and names: ${teamMembers.map((m: { id: string; name: string }) => `${m.id}:${m.name}`).join(", ")}. Always use exact team member names and IDs from the provided list.`
          },
          { role: "user", content: prompt }
        ],
        response_format: { type: "json_object" },
        max_completion_tokens: 4096,
      });

      const content = completion.choices[0]?.message?.content;
      if (!content) {
        return res.status(500).json({ error: "No response from AI" });
      }

      const plan = JSON.parse(content);
      
      plan.priorities.forEach((p: any) => {
        p.tasks.forEach((t: any) => {
          t.status = "todo";
        });
      });

      res.json(plan);
    } catch (error) {
      console.error("Error generating plan:", error);
      res.status(500).json({ error: "Failed to generate plan" });
    }
  });

  app.post("/api/generate-daily-focus", async (req, res) => {
    try {
      const { tasks, memberName } = req.body;

      if (!tasks || !memberName) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      const today = new Date().toISOString().split('T')[0];
      const taskList = tasks.map((t: any) => `- ${t.title} (Priority: ${t.priority}, Due: ${t.dueDate}, Status: ${t.status})`).join("\n");

      const completion = await openai.chat.completions.create({
        model: "gpt-5-mini",
        messages: [
          {
            role: "system",
            content: `You are an AI daily planner. Today is ${today}. Create a focused daily plan.`
          },
          {
            role: "user",
            content: `Create a daily focus list for ${memberName}. Maximum 5 tasks for today. Highlight any items due within 48 hours as urgent.

Current tasks:\n${taskList}

Respond with JSON: { "focusTasks": [{ "taskId": "id", "reason": "why this is a focus today" }], "dailyMessage": "A brief friendly motivational note for the day" }`
          }
        ],
        response_format: { type: "json_object" },
        max_completion_tokens: 1024,
      });

      const content = completion.choices[0]?.message?.content;
      if (!content) {
        return res.status(500).json({ error: "No response from AI" });
      }

      res.json(JSON.parse(content));
    } catch (error) {
      console.error("Error generating daily focus:", error);
      res.status(500).json({ error: "Failed to generate daily focus" });
    }
  });

  registerTimelineRoutes(app);
  registerBasicTimelineRoutes(app);

  const httpServer = createServer(app);
  return httpServer;
}
