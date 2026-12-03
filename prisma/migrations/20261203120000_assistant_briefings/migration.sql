-- Assistente do admin, passo 5: cache diario do cartao "Hoje" do painel.
-- Prisma acessa sem RLS; RLS ligada para bloquear a API publica do Supabase.

-- CreateTable
CREATE TABLE "assistant_briefings" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" VARCHAR(10) NOT NULL,
    "locale" VARCHAR(5) NOT NULL,
    "source" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "model" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assistant_briefings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "assistant_briefings_userId_date_key" ON "assistant_briefings"("userId", "date");

-- AddForeignKey
ALTER TABLE "assistant_briefings" ADD CONSTRAINT "assistant_briefings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "assistant_briefings" ENABLE ROW LEVEL SECURITY;
