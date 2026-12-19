CREATE TABLE "PickupFeedback" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pickupRequestId" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL CHECK ("rating" BETWEEN 1 AND 5),
    "comment" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PickupFeedback_pickupRequestId_key" UNIQUE ("pickupRequestId")
);

CREATE INDEX "PickupFeedback_householdId_createdAt_idx" ON "PickupFeedback"("householdId", "createdAt");
