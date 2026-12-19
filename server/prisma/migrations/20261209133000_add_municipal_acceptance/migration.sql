CREATE TABLE "MunicipalAcceptance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pickupRequestId" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "acceptedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipalAcceptance_pickupRequestId_fkey" FOREIGN KEY ("pickupRequestId") REFERENCES "PickupRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MunicipalAcceptance_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "MunicipalAcceptance_pickupRequestId_key" ON "MunicipalAcceptance"("pickupRequestId");
CREATE INDEX "MunicipalAcceptance_adminId_acceptedAt_idx" ON "MunicipalAcceptance"("adminId", "acceptedAt");
