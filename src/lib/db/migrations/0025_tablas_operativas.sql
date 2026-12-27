-- 0025 — Tablas que el esquema declara y ninguna migración creaba.
--
-- erp_account_mapping: equivalencia de cuentas del ERP al PUC.
-- macro_factors:       IPC, TRM y tasa del BanRep del día.
-- agent_telemetry:     consumo y costo de cada llamada a un agente.
--
-- Idempotente y aditiva: donde ya existan (creadas con db:push) no las toca.

CREATE TABLE IF NOT EXISTS "erp_account_mapping" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "provider" text NOT NULL,
  "erp_account" text NOT NULL,
  "puc_account" text NOT NULL,
  "puc_name" text,
  "valid_from" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "erp_mapping_unique_idx" ON "erp_account_mapping" ("workspace_id", "provider", "erp_account");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "macro_factors" (
  "id" serial PRIMARY KEY NOT NULL,
  "ipc" real NOT NULL,
  "trm" real NOT NULL,
  "tasa_banrep" real NOT NULL,
  "fuente" text NOT NULL,
  "fecha_actualizacion" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "agent_telemetry" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "report_id" uuid REFERENCES "reports"("id") ON DELETE SET NULL,
  "agent_name" text NOT NULL,
  "model_id" text NOT NULL,
  "input_tokens" integer,
  "output_tokens" integer,
  "reasoning_tokens" integer,
  "cached_input_tokens" integer,
  "cost_usd_micros" integer,
  "elapsed_ms" integer NOT NULL,
  "finish_reason" text,
  "fallback_used" boolean DEFAULT false NOT NULL,
  "first_pass_reasoning_tokens" integer,
  "first_pass_finish_reason" text,
  "created_at" timestamp DEFAULT now() NOT NULL
);
