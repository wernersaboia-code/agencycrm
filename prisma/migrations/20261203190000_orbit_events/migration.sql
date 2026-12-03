-- Passo 7 do plano do assistente: fila de eventos para o Orbit.
-- Cada linha é um evento (cadastro, compra, contato, amostra) a entregar em
-- POST /api/integrations/easyprospect do Orbit. O id é o id do evento lá e se
-- repete em todo reenvio. sentAt e nextAttemptAt nulos = desistiu (erro permanente ou
-- tentativas esgotadas).
-- Prisma acessa sem RLS; RLS ligada para bloquear a API publica do Supabase.

-- CreateTable
CREATE TABLE "orbit_events" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "lastError" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orbit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "orbit_events_sentAt_nextAttemptAt_idx" ON "orbit_events"("sentAt", "nextAttemptAt");

ALTER TABLE "orbit_events" ENABLE ROW LEVEL SECURITY;
