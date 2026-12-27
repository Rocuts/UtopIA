-- 0024 — Protección de datos personales (Ley 1581 de 2012).
--
-- privacy_consents: prueba de la autorización del titular.
-- privacy_requests: consultas, reclamos, revocatorias y supresiones con su
--                   vencimiento en días hábiles.
--
-- Idempotente y aditiva: no toca ninguna tabla existente. Sin FK a "user": la
-- prueba debe sobrevivir a la supresión de la cuenta.

CREATE TABLE IF NOT EXISTS "privacy_consents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "workspace_id" uuid REFERENCES "workspaces"("id") ON DELETE SET NULL,
  "user_id" text,
  "titular_correo" text,
  "accion" varchar(16) NOT NULL,
  "politica_version" varchar(48) NOT NULL,
  "politica_sha256" varchar(64) NOT NULL,
  "responsable_identificado" boolean NOT NULL,
  "finalidades" jsonb NOT NULL,
  "canal" varchar(16) NOT NULL,
  "ip" varchar(64),
  "user_agent" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "pc_accion_chk" CHECK ("accion" IN ('otorgada', 'revocada'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pc_user_idx" ON "privacy_consents" ("user_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pc_workspace_idx" ON "privacy_consents" ("workspace_id", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "privacy_requests" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "radicado" varchar(24) NOT NULL,
  "workspace_id" uuid REFERENCES "workspaces"("id") ON DELETE SET NULL,
  "user_id" text,
  "tipo" varchar(16) NOT NULL,
  "titular_nombre" text,
  "titular_correo" text NOT NULL,
  "descripcion" text NOT NULL,
  "estado" varchar(16) DEFAULT 'radicada' NOT NULL,
  "recibida_at" timestamp with time zone DEFAULT now() NOT NULL,
  "vence_el" date NOT NULL,
  "prorroga_hasta" date,
  "prorroga_motivo" text,
  "respondida_at" timestamp with time zone,
  "respuesta" text,
  "resultado" jsonb,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "pr_tipo_chk" CHECK ("tipo" IN ('consulta', 'reclamo', 'revocatoria', 'supresion')),
  CONSTRAINT "pr_estado_chk" CHECK ("estado" IN ('radicada', 'en_tramite', 'respondida')),
  CONSTRAINT "pr_prorroga_chk" CHECK ("prorroga_hasta" IS NULL OR ("prorroga_hasta" > "vence_el" AND "prorroga_motivo" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pr_radicado_uniq" ON "privacy_requests" ("radicado");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pr_user_idx" ON "privacy_requests" ("user_id", "recibida_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pr_workspace_idx" ON "privacy_requests" ("workspace_id", "recibida_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pr_vencimiento_idx" ON "privacy_requests" ("estado", "vence_el");
