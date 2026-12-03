-- Remoção do CRM interno (passo 6 do plano do assistente, 03.12.2026).
-- O CRM passa a ser o Orbit; nada destes dados vai para lá (só a equipe usava).
-- Rodar o backup (scripts/backup-crm.mjs) ANTES de aplicar.
--
-- CASCADE + IF EXISTS de propósito: o banco tem drift conhecido de índices
-- nestas tabelas, e o DROP TABLE em cascata leva as chaves estrangeiras junto
-- sem depender dos nomes exatos de cada constraint.

ALTER TABLE "users" DROP COLUMN IF EXISTS "activeWorkspaceId";

DROP TABLE IF EXISTS "email_sends" CASCADE;
DROP TABLE IF EXISTS "campaign_enrollments" CASCADE;
DROP TABLE IF EXISTS "campaign_steps" CASCADE;
DROP TABLE IF EXISTS "calls" CASCADE;
DROP TABLE IF EXISTS "campaigns" CASCADE;
DROP TABLE IF EXISTS "email_templates" CASCADE;
DROP TABLE IF EXISTS "tags_on_leads" CASCADE;
DROP TABLE IF EXISTS "tags" CASCADE;
DROP TABLE IF EXISTS "leads" CASCADE;
DROP TABLE IF EXISTS "suppressions" CASCADE;
DROP TABLE IF EXISTS "workspace_members" CASCADE;
DROP TABLE IF EXISTS "workspaces" CASCADE;

DROP TYPE IF EXISTS "LeadStatus";
DROP TYPE IF EXISTS "LeadSource";
DROP TYPE IF EXISTS "CompanySize";
DROP TYPE IF EXISTS "CampaignStatus";
DROP TYPE IF EXISTS "EmailSendStatus";
DROP TYPE IF EXISTS "CallResult";
DROP TYPE IF EXISTS "TemplateCategory";
DROP TYPE IF EXISTS "CampaignType";
DROP TYPE IF EXISTS "StepCondition";
DROP TYPE IF EXISTS "EnrollmentStatus";
DROP TYPE IF EXISTS "WorkspacePlan";
DROP TYPE IF EXISTS "WorkspaceMemberRole";
DROP TYPE IF EXISTS "SuppressionReason";
DROP TYPE IF EXISTS "BounceType";
