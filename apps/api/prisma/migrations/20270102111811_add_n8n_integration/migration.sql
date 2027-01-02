-- AlterEnum
ALTER TYPE "AuditEntity" ADD VALUE 'INTEGRATION_CREDENTIALS';

-- CreateTable
CREATE TABLE "N8nCredential" (
    "id" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "key_prefix" TEXT NOT NULL,
    "label" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "N8nCredential_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "N8nCredential_key_hash_key" ON "N8nCredential"("key_hash");

-- CreateIndex
CREATE INDEX "N8nCredential_revoked_at_idx" ON "N8nCredential"("revoked_at");

-- AddForeignKey
ALTER TABLE "N8nCredential" ADD CONSTRAINT "N8nCredential_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
