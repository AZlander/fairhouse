-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "house" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "link_hash" TEXT NOT NULL,
    "recovery_hash" TEXT NOT NULL,
    "rounding" TEXT NOT NULL DEFAULT 'exact',
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "house_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "house_link_hash_key" ON "house"("link_hash");

-- CreateIndex
CREATE UNIQUE INDEX "house_recovery_hash_key" ON "house"("recovery_hash");

