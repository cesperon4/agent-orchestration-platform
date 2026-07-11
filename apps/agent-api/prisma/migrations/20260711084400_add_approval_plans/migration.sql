-- CreateEnum
CREATE TYPE "approval_plan_status" AS ENUM ('pending', 'approved', 'rejected', 'expired');

-- CreateTable
CREATE TABLE "agent_approval_plans" (
    "id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "proposed_actions" JSONB NOT NULL,
    "status" "approval_plan_status" NOT NULL,
    "approved_at" TIMESTAMP(3),
    "approved_by" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_approval_plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_approval_plans_session_id_created_at_idx" ON "agent_approval_plans"("session_id", "created_at");

-- AddForeignKey
ALTER TABLE "agent_approval_plans" ADD CONSTRAINT "agent_approval_plans_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "agent_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
