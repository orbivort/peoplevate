-- CreateEnum
CREATE TYPE "AuthMethod" AS ENUM ('PASSWORD', 'OIDC');

-- AlterTable
ALTER TABLE "RefreshToken" ADD COLUMN     "auth_method" "AuthMethod" NOT NULL DEFAULT 'PASSWORD',
ADD COLUMN     "oidc_refresh_token" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "oidc_issuer" TEXT,
ADD COLUMN     "oidc_subject" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_oidc_issuer_oidc_subject_key" ON "User"("oidc_issuer", "oidc_subject");
