-- Assistente do admin, passo 2: conversas salvas, mensagens e memoria.
-- Prisma acessa sem RLS; RLS ligada para bloquear a API publica do Supabase.

-- CreateTable
CREATE TABLE "assistant_threads" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summarizedMessages" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assistant_threads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assistant_messages" (
    "id" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "uiId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "parts" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assistant_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assistant_memories" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "content" VARCHAR(500) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "source" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "ownerId" TEXT,
    "createdById" TEXT,
    "approvedById" TEXT,
    "sourceThreadId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assistant_memories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assistant_threads_userId_updatedAt_idx" ON "assistant_threads"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "assistant_messages_threadId_createdAt_idx" ON "assistant_messages"("threadId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "assistant_messages_threadId_uiId_key" ON "assistant_messages"("threadId", "uiId");

-- CreateIndex
CREATE INDEX "assistant_memories_ownerId_status_dueAt_idx" ON "assistant_memories"("ownerId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "assistant_memories_kind_status_updatedAt_idx" ON "assistant_memories"("kind", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "assistant_memories_sourceThreadId_idx" ON "assistant_memories"("sourceThreadId");

-- AddForeignKey
ALTER TABLE "assistant_threads" ADD CONSTRAINT "assistant_threads_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_messages" ADD CONSTRAINT "assistant_messages_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "assistant_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_memories" ADD CONSTRAINT "assistant_memories_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_memories" ADD CONSTRAINT "assistant_memories_sourceThreadId_fkey" FOREIGN KEY ("sourceThreadId") REFERENCES "assistant_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "assistant_threads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assistant_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assistant_memories" ENABLE ROW LEVEL SECURITY;
