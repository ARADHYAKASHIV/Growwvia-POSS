# PRD: Growwvia Restaurant & Café POS System

## 1. Introduction / Overview
Growwvia POS is an offline-first, self-hosted Restaurant & Café Point-of-Sale and Operations system built on a NestJS + PostgreSQL + Next.js monorepo architecture, tailored for cafés, coffee bars, bakeries, and bistros with a **Warm Café & Bistro** visual identity.

## 2. Goals
- Deliver a complete monorepo (`@growwvia/types`, `@growwvia/backend`, `@growwvia/web`) with Docker Compose support.
- Enforce server-authoritative money math (`round2`, tax-inclusive GST backing-out, pro-rata discount scaling, multi-payment settlement).
- Separate order acceptance, kitchen ticket (KDS), and billing state machines with compare-and-set concurrency guards.
- Provide all 5 core modules in v1: POS Billing & Cart, Tables & QR Ordering, Kitchen Display System (KDS), Menu & Inventory, and Dashboard & Reports.

## 3. User Stories

### US-001: Monorepo & Shared Types (`@growwvia/types`)
**Description:** As a developer, I want a shared types package with Zod schemas, `round2` settlement math, and `KOT_TRANSITIONS` so backend and frontend share one source of truth.
**Acceptance Criteria:**
- [ ] `pnpm-workspace.yaml`, `turbo.json`, `package.json`, `docker-compose.yml` configured.
- [ ] `packages/types` exports `KOT_TRANSITIONS`, `round2`, `computeBill`, and Zod DTOs.
- [ ] Typecheck passes.

### US-002: Database Schema & Café Seed (`apps/backend/prisma`)
**Description:** As an operator, I want a PostgreSQL Prisma schema and realistic Growwvia Café seed data so the system boots ready to use.
**Acceptance Criteria:**
- [ ] Prisma schema defines `User`, `Role`, `Floor`, `Table`, `MenuCategory`, `MenuItem`, `ModifierGroup`, `Modifier`, `Order`, `OrderItem`, `Kot`, `KotItem`, `Payment`, `Ingredient`, `RecipeIngredient`, `StockMovement`.
- [ ] `prisma/seed.ts` seeds staff (PINs), 2 floors, 12 tables with QR tokens, 5 café categories, 16+ menu items, modifier groups, and ingredients.
- [ ] `prisma generate` and TypeScript typecheck pass.

### US-003: Auth, RBAC & PIN Quick-Switch (`apps/backend`)
**Description:** As a café manager, I want JWT cookie auth and fast 4-digit PIN switching with permission guards so shared terminals stay secure.
**Acceptance Criteria:**
- [ ] `POST /v1/auth/login`, `POST /v1/auth/pin-switch`, `POST /v1/auth/logout`, `GET /v1/auth/me`.
- [ ] `@RequirePermission(...)` guard enforces granular permissions on all protected routes.
- [ ] Unit tests and typecheck pass.

### US-004: Menu, Tables & Public QR Ordering API (`apps/backend`)
**Description:** As a guest or staff member, I want to manage menu items, floor tables, and place QR orders from a table token.
**Acceptance Criteria:**
- [ ] CRUD endpoints for categories, menu items, modifier groups, floors, and tables.
- [ ] `GET /v1/public/qr/:token` returns branch info, table info, and available menu.
- [ ] `POST /v1/public/qr/:token/orders` creates a `PENDING` order and emits realtime socket event.
- [ ] Typecheck passes.

### US-005: Orders, Server-Authoritative Billing & KDS Gateway (`apps/backend`)
**Description:** As a cashier or barista, I want to create orders, preview bills, settle multi-method payments, deduct inventory, and advance KOT tickets in real time.
**Acceptance Criteria:**
- [ ] `POST /v1/orders`, `POST /v1/orders/:id/bill-preview`, `POST /v1/orders/:id/checkout`, `POST /v1/orders/:id/split`, `POST /v1/orders/:id/cancel`.
- [ ] `PATCH /v1/kds/kots/:id/status` enforces `KOT_TRANSITIONS` compare-and-set.
- [ ] Checkout deducts `RecipeIngredient` quantities into `StockMovement` inside a DB transaction.
- [ ] Settlement unit tests and typecheck pass.

### US-006: Inventory & Reports API (`apps/backend`)
**Description:** As a manager, I want to track ingredient stock levels, log restocks/waste, and view daily sales & top-item reports.
**Acceptance Criteria:**
- [ ] `GET /v1/inventory/ingredients`, `POST /v1/inventory/adjust`, `GET /v1/inventory/movements`.
- [ ] `GET /v1/reports/summary` returns revenue, order count, average ticket, payment breakdown, hourly curve, and top items.
- [ ] Typecheck passes.

### US-007: Warm Café & Bistro Shell & Login (`apps/web`)
**Description:** As a staff member, I want a responsive Warm Café & Bistro app shell with collapsible sidebar and PIN login.
**Acceptance Criteria:**
- [ ] Warm cream/espresso/terracotta CSS tokens, `tabular-nums`, accessible focus rings, mobile drawer below `lg`.
- [ ] `/login` supports email/password and 4-digit PIN pad.
- [ ] Typecheck and Next.js build pass.

### US-008: POS Billing Screen (`apps/web`)
**Description:** As a cashier, I want a fast touch-friendly POS screen with category tabs, modifier modal, table selector, bill preview, multi-payment checkout, and printable receipt.
**Acceptance Criteria:**
- [ ] `/pos` renders menu grid, search, modifier dialog, cart, dine-in/takeaway toggle, discount/tip, and checkout modal (Cash/Card/UPI).
- [ ] Receipt modal supports browser print.
- [ ] Typecheck and Next.js build pass.

### US-009: Tables, QR Menu & KDS Screens (`apps/web`)
**Description:** As floor and kitchen staff, I want live floor maps with QR codes, a guest QR ordering page, and a high-legibility KDS board.
**Acceptance Criteria:**
- [ ] `/tables` shows floors, color-coded table tiles, elapsed timers, and QR code modal.
- [ ] `/q/[token]` lets guests browse menu, pick modifiers, and submit an order.
- [ ] `/kds` shows live KOT columns (`NEW`, `PREPARING`, `READY`) with elapsed timers and 1-tap status advance.
- [ ] Typecheck and Next.js build pass.

### US-010: Menu, Inventory & Reports Screens (`apps/web`)
**Description:** As a manager, I want screens to manage menu items, adjust ingredient stock, and inspect daily sales analytics.
**Acceptance Criteria:**
- [ ] `/menu` lists items with availability toggle and create/edit modal.
- [ ] `/inventory` shows stock levels, low-stock badges, and restock/waste modal.
- [ ] `/reports` renders KPI cards, hourly Recharts area chart, payment breakdown, and top-sellers table.
- [ ] Full monorepo `typecheck`, `test`, and `build` pass.
