-- CreateEnum
CREATE TYPE "CreditKind" AS ENUM ('GRANT_MONTHLY', 'GRANT_WELCOME', 'EXPIRE', 'RESERVE', 'REFUND');

-- CreateEnum
CREATE TYPE "CreditBucket" AS ENUM ('MONTHLY', 'BONUS');

-- CreateEnum
CREATE TYPE "PaidAction" AS ENUM ('CONCEPT', 'BACKGROUND', 'REMOVE_OBJECT', 'RECOLOR');

-- CreateEnum
CREATE TYPE "ReceiptStatus" AS ENUM ('WAITING', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "CreditEntry" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "kind" "CreditKind" NOT NULL,
    "bucket" "CreditBucket" NOT NULL,
    "amount" INTEGER NOT NULL,
    "receiptId" TEXT,
    "grantKey" TEXT,
    "actorUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Receipt" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "action" "PaidAction" NOT NULL,
    "cost" INTEGER NOT NULL,
    "status" "ReceiptStatus" NOT NULL DEFAULT 'WAITING',
    "failureReason" TEXT,
    "projectId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMP(3),

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CreditEntry_grantKey_key" ON "CreditEntry"("grantKey");

-- CreateIndex
CREATE INDEX "CreditEntry_workspaceId_createdAt_idx" ON "CreditEntry"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CreditEntry_receiptId_kind_bucket_key" ON "CreditEntry"("receiptId", "kind", "bucket");

-- CreateIndex
CREATE INDEX "Receipt_status_createdAt_idx" ON "Receipt"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_workspaceId_idempotencyKey_key" ON "Receipt"("workspaceId", "idempotencyKey");

-- Append-only ledger: reject UPDATE and DELETE on "CreditEntry" (TRUNCATE is unaffected).
CREATE FUNCTION credit_entry_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'CreditEntry is append-only (% not allowed)', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER credit_entry_append_only
BEFORE UPDATE OR DELETE ON "CreditEntry"
FOR EACH ROW EXECUTE FUNCTION credit_entry_append_only();
