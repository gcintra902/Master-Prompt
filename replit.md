# AI Executive Planner

## Overview

AI Executive Planner is a SaaS mobile/web application built with Expo (React Native) and an Express backend. It helps small teams (3–20 employees) replace chaotic task management with AI-driven weekly execution planning and team alignment. The core workflow: business owners input weekly goals and context, an AI generates structured execution plans with priorities and tasks, and team members view and update their assigned work.

This is **not** a CRM, accounting system, or complex project management tool. It's a focused execution planner that turns business goals into clear weekly and daily plans.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend (Expo / React Native)

- **Framework**: Expo SDK 54 with expo-router for file-based routing
- **Navigation**: Tab-based navigation with role-based routing:
  - `(owner-tabs)` — Owner/Manager views: Plan creation, Dashboard, Timeline (property tracking), Team management
  - `(employee-tabs)` — Employee views: Today's tasks, Weekly overview
- **State Management**: React Context (`AppProvider` in `lib/app-context.tsx`) with AsyncStorage for local persistence. Role, user data, team members, weekly plans, and task status are managed here.
- **Data Fetching**: TanStack React Query with a custom `apiRequest` helper (`lib/query-client.ts`) that resolves the API URL from `EXPO_PUBLIC_DOMAIN`
- **Fonts**: Inter (Google Fonts) loaded via `@expo-google-fonts/inter`
- **UI Libraries**: expo-haptics, expo-blur, expo-linear-gradient, expo-glass-effect, react-native-reanimated, react-native-gesture-handler, react-native-keyboard-controller
- **Styling**: StyleSheet-based with a centralized color constants file (`constants/colors.ts`), light theme only currently

### Backend (Express)

- **Server**: Express 5 running in `server/index.ts` with CORS configured for Replit domains and localhost
- **API Routes** (`server/routes.ts`):
  - `POST /api/generate-plan` — Takes weekly input (revenue goal, objectives, deadlines, bottlenecks, events, team members) and calls OpenAI to generate a structured weekly execution plan with 3 priorities and tasks
  - `POST /api/generate-daily-focus` — Generates a daily focus message for individual team members
- **AI Integration**: OpenAI SDK configured via Replit AI Integrations environment variables (`AI_INTEGRATIONS_OPENAI_API_KEY`, `AI_INTEGRATIONS_OPENAI_BASE_URL`)
- **Storage**: Currently uses in-memory storage (`MemStorage` in `server/storage.ts`) for users. Most app state (plans, tasks, team) lives client-side in AsyncStorage via the AppProvider context.

### Database

- **ORM**: Drizzle ORM configured for PostgreSQL (`drizzle.config.ts`)
- **Schema** (`shared/schema.ts`): Currently minimal — just a `users` table with id, username, password
- **Chat Models** (`shared/models/chat.ts`): `conversations` and `messages` tables defined but part of the Replit integration scaffolding
- **Connection**: Expects `DATABASE_URL` environment variable. Database is used by Replit integration features (chat storage) but the main app data is currently client-side.
- **Migrations**: Output to `./migrations` directory, run with `drizzle-kit push`

### Authentication & Roles

- **Current implementation**: Simple role selection screen (owner/manager/employee) with name input — no real authentication yet
- **Roles**: Owner, Manager, Employee. Owner and Manager route to `(owner-tabs)`, Employee routes to `(employee-tabs)`
- **Session persistence**: Role and user info stored in AsyncStorage

### Build & Deployment

- **Dev**: Two processes — `expo:dev` for the Expo frontend, `server:dev` (tsx) for the Express backend
- **Production build**: `expo:static:build` creates a static web export, `server:build` bundles the server with esbuild, `server:prod` runs the production server which serves the static build
- **Build script** (`scripts/build.js`): Custom script that starts Metro bundler, fetches the web bundle, and writes static files
- **Proxy**: In development, the Express server proxies non-API requests to the Expo dev server via `http-proxy-middleware`

### Replit Integrations (Scaffolding)

The `server/replit_integrations/` directory contains pre-built integration modules:
- **Chat**: Conversation and message CRUD with OpenAI streaming
- **Audio**: Voice recording, speech-to-text, text-to-speech with ffmpeg conversion
- **Image**: Image generation via gpt-image-1
- **Batch**: Rate-limited batch processing utility with retries

These are scaffolded but not all actively used by the main application flow.

### Key Design Decisions

1. **Client-side state for MVP**: Weekly plans, tasks, and team data are stored in AsyncStorage rather than the database. This simplifies the MVP but means data doesn't sync across devices. The database schema exists and should be extended when persistence is needed.

2. **AI-generated plans**: The core differentiator — OpenAI generates structured JSON plans from business context. The prompt engineering is in `server/routes.ts` and requests exactly 3 priorities with tasks, assignments, and due dates.

3. **Role-based tab navigation**: Clean separation between owner/manager views (plan creation, dashboard, team management) and employee views (daily tasks, weekly overview).

4. **Property/Timeline feature**: An additional feature for tracking properties with timeline events — appears to be for construction/real estate use cases. Lives in the owner tabs.

## External Dependencies

- **OpenAI API** (via Replit AI Integrations): Powers plan generation and daily focus messages. Configured through `AI_INTEGRATIONS_OPENAI_API_KEY` and `AI_INTEGRATIONS_OPENAI_BASE_URL` environment variables. Uses `gpt-4o` for text and `gpt-image-1` for images.
- **PostgreSQL**: Connected via `DATABASE_URL` environment variable. Used by Drizzle ORM for user and chat data storage.
- **AsyncStorage**: Client-side persistence for app state (plans, tasks, team members, user role).
- **Expo Services**: Splash screen, fonts, haptics, image picker, location, and other Expo SDK modules.
- **Replit Environment**: Uses `REPLIT_DEV_DOMAIN`, `REPLIT_DOMAINS`, `REPLIT_INTERNAL_APP_DOMAIN` for CORS and URL resolution.