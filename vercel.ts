/**
 * Vercel project configuration (Ola 0.F migration).
 *
 * This file REPLACES vercel.json. The two cannot coexist — Vercel chooses
 * one and ignores the other. See:
 *   https://vercel.com/docs/project-configuration/vercel-ts
 *
 * Why migrate:
 *  - Type-checked config (catches typos in cron paths, function globs, etc.).
 *  - Per-route maxDuration becomes self-documenting and version-controlled.
 *  - We can compute config dynamically from environment vars later (e.g.
 *    different cron schedules per environment).
 */

import { type VercelConfig } from '@vercel/config/v1';

export const config: VercelConfig = {
  framework: 'nextjs',

  // Fluid Compute is enabled by default for new projects (since April 2025).
  // We declare it explicitly so the intent is reviewable and so a project
  // recreate doesn't silently fall back to legacy serverless.
  fluid: true,

  // Per-function configuration. Keys are globs relative to repo root.
  //
  // maxDuration rationale:
  //   300s — multi-agent LLM pipelines (financial / audit / planning) that
  //          fan out to several gpt-4o-mini calls and stream SSE.
  //   120s — single-agent LLM calls (quality, repair-chat) and OCR pipelines
  //          (upload, pyme uploads) where gpt-4o vision can run long on
  //          dense scanned PDFs.
  //   default (Pro plan) — everything else. CRUD / cron / lightweight
  //          orchestrations don't need an override.
  //
  // memory is intentionally NOT set here. With Fluid Compute enabled,
  // memory must be configured in the project dashboard (vercel.ts memory
  // settings are ignored when fluid: true).
  functions: {
    // Multi-agent financial / advisory pipelines (sequential or parallel
    // chains of generateText calls).
    'src/app/api/financial-report/route.ts': { maxDuration: 300 },
    'src/app/api/financial-report/export/route.ts': { maxDuration: 300 },
    // Con `supportsCancellation` la fase se detiene si el cliente se desconecta:
    // su resultado sólo viaja en la respuesta. `maxDuration` igual al de la ruta.
    'src/app/api/financial-report/niif/route.ts': { maxDuration: 800, supportsCancellation: true },
    'src/app/api/financial-report/strategy/route.ts': { maxDuration: 800, supportsCancellation: true },
    'src/app/api/financial-report/governance/route.ts': { maxDuration: 800, supportsCancellation: true },
    'src/app/api/financial-audit/route.ts': { maxDuration: 300 },
    'src/app/api/tax-planning/route.ts': { maxDuration: 300 },
    'src/app/api/transfer-pricing/route.ts': { maxDuration: 300 },
    'src/app/api/business-valuation/route.ts': { maxDuration: 300 },
    'src/app/api/fiscal-audit-opinion/route.ts': { maxDuration: 300 },
    'src/app/api/tax-reconciliation/route.ts': { maxDuration: 300 },
    'src/app/api/feasibility-study/route.ts': { maxDuration: 300 },

    // Single-agent meta auditors and repair / debug flows.
    'src/app/api/financial-quality/route.ts': { maxDuration: 300 },
    'src/app/api/repair-chat/route.ts': { maxDuration: 120 },

    // OCR / document ingestion (gpt-4o vision is the slow path).
    'src/app/api/upload/route.ts': { maxDuration: 120 },
    'src/app/api/pyme/uploads/route.ts': { maxDuration: 120 },
    'src/app/api/pyme/reports/monthly/route.ts': { maxDuration: 120 },

    // Future Ola 1 (núcleo contable). Listed pre-emptively so when the
    // route ships it already has an explicit budget.
    'src/app/api/accounting/opening-balance/route.ts': { maxDuration: 120 },

    // WS5 — Monthly Close Workflow.
    // start/route.ts: 60s covers the DB idempotency check + workflow start call.
    // cron/monthly-close/route.ts: 300s to iterate all workspaces and fire starts.
    'src/app/api/accounting/close/start/route.ts': { maxDuration: 60 },
    'src/app/api/cron/monthly-close/route.ts': { maxDuration: 300 },
    // D5.3 — Forensic Anomaly Detection cron.
    // 300s para iterar todos los workspaces con 6 reglas deterministas cada uno.
    'src/app/api/cron/anomaly-detection/route.ts': { maxDuration: 300 },

    // Ola Élite — Sentinel proactivo (P6).
    // 60s suficiente: cada check evalúa 4 triggers puros + 1 query DB de
    // alerts pending. Sin LLM, sin red externa más allá de Resend.
    'src/app/api/sentinel/check/route.ts': { maxDuration: 60 },
    'src/app/api/cron/sentinel/route.ts': { maxDuration: 300 },

    // ERP eventing/sync layer.
    // Webhook: 60s — 202 returned immediately; after() task uses remaining budget.
    // Cron sync: 300s — iterates all active workspaces via Promise.allSettled.
    'src/app/api/erp/webhook/[provider]/route.ts': { maxDuration: 60 },
    'src/app/api/cron/erp-sync/route.ts': { maxDuration: 300 },

    // Macro Colombia refresh: fetch BanRep (TRM/TIB) + DANE (IPC) + persist.
    // 60s es amplio: 3 llamadas HTTP externas + 1 insert Postgres.
    'src/app/api/cron/macro-refresh/route.ts': { maxDuration: 60 },
  },

  // Cron jobs (production deployment only). Endpoints under /api/cron/* are
  // exempted from the proxy CSRF check (see src/proxy.ts CSRF_ALLOWLIST).
  crons: [
    { path: '/api/cron/calendar-sync', schedule: '0 11 * * *' },
    // WS5: 1ro de cada mes a las 06:00 UTC = 01:00 Colombia (UTC-5).
    { path: '/api/cron/monthly-close', schedule: '0 6 1 * *' },
    // D5.3: escaneo forense nocturno — 04:00 UTC = 23:00 Colombia (UTC-5).
    { path: '/api/cron/anomaly-detection', schedule: '0 4 * * *' },
    // Ola Élite Sentinel: cada 6 horas — chequea los 4 triggers de pilares
    // y escala alerts >48h sin acción. Suficiente cadencia para insights
    // financieros (no necesita real-time).
    { path: '/api/cron/sentinel', schedule: '0 */6 * * *' },
    // ERP polling sync: cada 2 horas — ERPs sin push nativo (Alegra, Helisa,
    // World Office, ContaPyme). Horario laboral en Colombia: 06:00-22:00 COT.
    { path: '/api/cron/erp-sync', schedule: '0 */2 * * *' },
    // Macro Colombia: 12:00 UTC = 07:00 COT (antes de apertura mercados).
    // Actualiza IPC (DANE), TRM y Tasa BanRep desde datos.gov.co.
    { path: '/api/cron/macro-refresh', schedule: '0 12 * * *' },
  ],
};
