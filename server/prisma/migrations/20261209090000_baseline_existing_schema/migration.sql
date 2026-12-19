-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'HOUSEHOLD',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "pointsBalance" REAL NOT NULL DEFAULT 0,
    "leaderboardOptIn" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Address" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "label" TEXT NOT NULL,
    "street" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "postalCode" TEXT NOT NULL,
    "latitude" REAL,
    "longitude" REAL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Address_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PickupRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "requestedDate" DATETIME NOT NULL,
    "timeSlot" TEXT NOT NULL,
    "estimatedWeightKg" REAL NOT NULL,
    "notes" TEXT,
    "photoPath" TEXT,
    "householdId" TEXT NOT NULL,
    "addressId" TEXT NOT NULL,
    "assignedCollectorId" TEXT,
    "recyclingCenterId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PickupRequest_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PickupRequest_addressId_fkey" FOREIGN KEY ("addressId") REFERENCES "Address" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PickupRequest_assignedCollectorId_fkey" FOREIGN KEY ("assignedCollectorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PickupRequest_recyclingCenterId_fkey" FOREIGN KEY ("recyclingCenterId") REFERENCES "RecyclingCenter" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PickupSlotCapacity" (
    "date" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "timeSlot" TEXT NOT NULL,
    "bookedCount" INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY ("date", "area", "timeSlot")
);

-- CreateTable
CREATE TABLE "PickupSlotReservation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pickupId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "timeSlot" TEXT NOT NULL,
    CONSTRAINT "PickupSlotReservation_pickupId_fkey" FOREIGN KEY ("pickupId") REFERENCES "PickupRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PickupItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pickupRequestId" TEXT NOT NULL,
    "wasteCategoryId" TEXT NOT NULL,
    "verifiedWeightKg" REAL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PickupItem_pickupRequestId_fkey" FOREIGN KEY ("pickupRequestId") REFERENCES "PickupRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PickupItem_wasteCategoryId_fkey" FOREIGN KEY ("wasteCategoryId") REFERENCES "WasteCategory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StatusHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pickupRequestId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "actorId" TEXT,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StatusHistory_pickupRequestId_fkey" FOREIGN KEY ("pickupRequestId") REFERENCES "PickupRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StatusHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RecyclingCenter" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "latitude" REAL,
    "longitude" REAL,
    "managerId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RecyclingCenter_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WasteCategory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "pointRate" REAL NOT NULL DEFAULT 1
);

-- CreateTable
CREATE TABLE "CenterMaterial" (
    "recyclingCenterId" TEXT NOT NULL,
    "wasteCategoryId" TEXT NOT NULL,

    PRIMARY KEY ("recyclingCenterId", "wasteCategoryId"),
    CONSTRAINT "CenterMaterial_recyclingCenterId_fkey" FOREIGN KEY ("recyclingCenterId") REFERENCES "RecyclingCenter" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CenterMaterial_wasteCategoryId_fkey" FOREIGN KEY ("wasteCategoryId") REFERENCES "WasteCategory" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WasteGuideItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "recyclable" BOOLEAN NOT NULL,
    "preparation" TEXT NOT NULL,
    "searchTerms" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "WasteGuideItem_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "WasteCategory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PointsTransaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "pickupRequestId" TEXT,
    "redemptionId" TEXT,
    "type" TEXT NOT NULL,
    "points" REAL NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PointsTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PointsTransaction_pickupRequestId_fkey" FOREIGN KEY ("pickupRequestId") REFERENCES "PickupRequest" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PointsTransaction_redemptionId_fkey" FOREIGN KEY ("redemptionId") REFERENCES "Redemption" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Reward" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "pointsCost" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Redemption" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "rewardId" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Redemption_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Redemption_rewardId_fkey" FOREIGN KEY ("rewardId") REFERENCES "Reward" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "readAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Address_userId_idx" ON "Address"("userId");

-- CreateIndex
CREATE INDEX "PickupRequest_householdId_createdAt_idx" ON "PickupRequest"("householdId", "createdAt");

-- CreateIndex
CREATE INDEX "PickupRequest_assignedCollectorId_status_idx" ON "PickupRequest"("assignedCollectorId", "status");

-- CreateIndex
CREATE INDEX "PickupRequest_status_requestedDate_idx" ON "PickupRequest"("status", "requestedDate");

-- CreateIndex
CREATE UNIQUE INDEX "PickupSlotReservation_pickupId_key" ON "PickupSlotReservation"("pickupId");

-- CreateIndex
CREATE INDEX "PickupSlotReservation_date_area_timeSlot_idx" ON "PickupSlotReservation"("date", "area", "timeSlot");

-- CreateIndex
CREATE INDEX "PickupItem_pickupRequestId_idx" ON "PickupItem"("pickupRequestId");

-- CreateIndex
CREATE INDEX "StatusHistory_pickupRequestId_createdAt_idx" ON "StatusHistory"("pickupRequestId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RecyclingCenter_managerId_key" ON "RecyclingCenter"("managerId");

-- CreateIndex
CREATE UNIQUE INDEX "WasteCategory_name_key" ON "WasteCategory"("name");

-- CreateIndex
CREATE UNIQUE INDEX "WasteCategory_slug_key" ON "WasteCategory"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "WasteGuideItem_name_key" ON "WasteGuideItem"("name");

-- CreateIndex
CREATE UNIQUE INDEX "PointsTransaction_pickupRequestId_key" ON "PointsTransaction"("pickupRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "PointsTransaction_redemptionId_key" ON "PointsTransaction"("redemptionId");

-- CreateIndex
CREATE INDEX "PointsTransaction_userId_createdAt_idx" ON "PointsTransaction"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PointsTransaction_pickupRequestId_idx" ON "PointsTransaction"("pickupRequestId");

-- CreateIndex
CREATE INDEX "Redemption_userId_createdAt_idx" ON "Redemption"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

