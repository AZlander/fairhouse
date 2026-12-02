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

-- CreateTable
CREATE TABLE "place" (
    "id" TEXT NOT NULL,
    "house_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "has_ac" BOOLEAN NOT NULL DEFAULT false,
    "sort" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "place_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "person" (
    "id" TEXT NOT NULL,
    "house_id" TEXT NOT NULL,
    "nickname" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "person_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "occupancy" (
    "id" TEXT NOT NULL,
    "house_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "place_id" TEXT NOT NULL,
    "from_month" TEXT NOT NULL,
    "to_month" TEXT,

    CONSTRAINT "occupancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" TEXT NOT NULL,
    "house_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "person_id" TEXT,
    "is_manager" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_adjustment" (
    "id" TEXT NOT NULL,
    "house_id" TEXT NOT NULL,
    "place_id" TEXT NOT NULL,
    "amount_sen" INTEGER NOT NULL,
    "from_month" TEXT NOT NULL,

    CONSTRAINT "rent_adjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bill" (
    "id" TEXT NOT NULL,
    "house_id" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "amount_sen" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bill_member" (
    "bill_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "percent_bp" INTEGER,
    "custom_sen" INTEGER,

    CONSTRAINT "bill_member_pkey" PRIMARY KEY ("bill_id","person_id")
);

-- CreateTable
CREATE TABLE "bill_share" (
    "bill_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "amount_sen" INTEGER NOT NULL,
    "lines" JSONB NOT NULL,

    CONSTRAINT "bill_share_pkey" PRIMARY KEY ("bill_id","person_id")
);

-- CreateTable
CREATE TABLE "fee" (
    "id" TEXT NOT NULL,
    "house_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "amount_sen" INTEGER NOT NULL,
    "from_month" TEXT NOT NULL,
    "to_month" TEXT,

    CONSTRAINT "fee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment" (
    "id" TEXT NOT NULL,
    "house_id" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "amount_sen" INTEGER NOT NULL,
    "marked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "marked_by_session" TEXT NOT NULL,

    CONSTRAINT "payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "house_month" (
    "id" TEXT NOT NULL,
    "house_id" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "complete" BOOLEAN,
    "note" TEXT,
    "report" JSONB,
    "closed_at" TIMESTAMP(3),

    CONSTRAINT "house_month_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_event" (
    "id" TEXT NOT NULL,
    "house_id" TEXT NOT NULL,
    "month" TEXT,
    "session_id" TEXT,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "swap_round" (
    "id" TEXT NOT NULL,
    "house_id" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "prices" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "swap_round_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "swap_choice" (
    "round_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "place_id" TEXT NOT NULL,

    CONSTRAINT "swap_choice_pkey" PRIMARY KEY ("round_id","person_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "house_link_hash_key" ON "house"("link_hash");

-- CreateIndex
CREATE UNIQUE INDEX "house_recovery_hash_key" ON "house"("recovery_hash");

-- CreateIndex
CREATE INDEX "place_house_id_idx" ON "place"("house_id");

-- CreateIndex
CREATE INDEX "person_house_id_idx" ON "person"("house_id");

-- CreateIndex
CREATE UNIQUE INDEX "person_house_id_nickname_key" ON "person"("house_id", "nickname");

-- CreateIndex
CREATE INDEX "occupancy_house_id_idx" ON "occupancy"("house_id");

-- CreateIndex
CREATE INDEX "occupancy_person_id_idx" ON "occupancy"("person_id");

-- CreateIndex
CREATE UNIQUE INDEX "session_token_hash_key" ON "session"("token_hash");

-- CreateIndex
CREATE INDEX "session_house_id_idx" ON "session"("house_id");

-- CreateIndex
CREATE INDEX "rent_adjustment_house_id_idx" ON "rent_adjustment"("house_id");

-- CreateIndex
CREATE INDEX "rent_adjustment_place_id_from_month_idx" ON "rent_adjustment"("place_id", "from_month");

-- CreateIndex
CREATE INDEX "bill_house_id_month_idx" ON "bill"("house_id", "month");

-- CreateIndex
CREATE INDEX "fee_house_id_idx" ON "fee"("house_id");

-- CreateIndex
CREATE INDEX "payment_house_id_month_idx" ON "payment"("house_id", "month");

-- CreateIndex
CREATE UNIQUE INDEX "house_month_house_id_month_key" ON "house_month"("house_id", "month");

-- CreateIndex
CREATE INDEX "audit_event_house_id_month_idx" ON "audit_event"("house_id", "month");

-- CreateIndex
CREATE INDEX "swap_round_house_id_month_idx" ON "swap_round"("house_id", "month");

-- AddForeignKey
ALTER TABLE "place" ADD CONSTRAINT "place_house_id_fkey" FOREIGN KEY ("house_id") REFERENCES "house"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person" ADD CONSTRAINT "person_house_id_fkey" FOREIGN KEY ("house_id") REFERENCES "house"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occupancy" ADD CONSTRAINT "occupancy_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occupancy" ADD CONSTRAINT "occupancy_place_id_fkey" FOREIGN KEY ("place_id") REFERENCES "place"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_house_id_fkey" FOREIGN KEY ("house_id") REFERENCES "house"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_adjustment" ADD CONSTRAINT "rent_adjustment_house_id_fkey" FOREIGN KEY ("house_id") REFERENCES "house"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_adjustment" ADD CONSTRAINT "rent_adjustment_place_id_fkey" FOREIGN KEY ("place_id") REFERENCES "place"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill" ADD CONSTRAINT "bill_house_id_fkey" FOREIGN KEY ("house_id") REFERENCES "house"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_member" ADD CONSTRAINT "bill_member_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_member" ADD CONSTRAINT "bill_member_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_share" ADD CONSTRAINT "bill_share_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_share" ADD CONSTRAINT "bill_share_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee" ADD CONSTRAINT "fee_house_id_fkey" FOREIGN KEY ("house_id") REFERENCES "house"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee" ADD CONSTRAINT "fee_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_house_id_fkey" FOREIGN KEY ("house_id") REFERENCES "house"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_marked_by_session_fkey" FOREIGN KEY ("marked_by_session") REFERENCES "session"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "house_month" ADD CONSTRAINT "house_month_house_id_fkey" FOREIGN KEY ("house_id") REFERENCES "house"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_house_id_fkey" FOREIGN KEY ("house_id") REFERENCES "house"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "session"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "swap_round" ADD CONSTRAINT "swap_round_house_id_fkey" FOREIGN KEY ("house_id") REFERENCES "house"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "swap_choice" ADD CONSTRAINT "swap_choice_round_id_fkey" FOREIGN KEY ("round_id") REFERENCES "swap_round"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "swap_choice" ADD CONSTRAINT "swap_choice_place_id_fkey" FOREIGN KEY ("place_id") REFERENCES "place"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "swap_choice" ADD CONSTRAINT "swap_choice_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

