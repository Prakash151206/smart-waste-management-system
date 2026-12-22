import { Router } from "express";
import { Prisma } from "@prisma/client";
import { authenticate, requireRole } from "../../auth";
import { prisma } from "../../db";
import { routeParam } from "../../routes/utils";

export const municipalRequestsAddonRouter = Router();

municipalRequestsAddonRouter.get("/requests", authenticate, requireRole("ADMIN"), async (_request, response, next) => {
  try {
    const pickups = await prisma.pickupRequest.findMany({
      where: { status: "REQUESTED" },
      include: {
        address: true,
        items: { include: { wasteCategory: true } },
        history: { orderBy: { createdAt: "asc" }, include: { actor: { select: { fullName: true } } } },
        household: { select: { id: true, fullName: true, email: true } },
        assignedCollector: { select: { id: true, fullName: true, email: true } },
        municipalAcceptance: { select: { id: true, acceptedAt: true } }
      },
      orderBy: [{ requestedDate: "asc" }, { createdAt: "asc" }],
      take: 200
    });
    response.json({ pickups });
  } catch (error) {
    next(error);
  }
});

municipalRequestsAddonRouter.post("/pickups/:id/accept", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  const pickupId = routeParam(request, "id");
  try {
    const pickup = await prisma.pickupRequest.findUnique({
      where: { id: pickupId },
      select: { id: true, status: true, householdId: true }
    });
    if (!pickup) {
      response.status(404).json({ error: "Pickup request not found." });
      return;
    }
    if (pickup.status !== "REQUESTED") {
      response.status(409).json({ error: "Only pending pickup requests can be accepted." });
      return;
    }

    await prisma.$transaction(async (transaction) => {
      await transaction.municipalAcceptance.create({
        data: { pickupRequestId: pickup.id, adminId: request.user!.id }
      });
      await transaction.statusHistory.create({
        data: {
          pickupRequestId: pickup.id,
          status: "REQUESTED",
          actorId: request.user!.id,
          note: "Municipality accepted the request. Collector assignment is pending."
        }
      });
      await transaction.notification.create({
        data: {
          userId: pickup.householdId,
          title: "Pickup request accepted",
          message: "Your waste order has been approved. Our team expects to arrive within 2-3 days. If your waste is already collected, please contact the local municipal officer."
        }
      });
    });
    response.json({ message: "Pickup request accepted. Assign a collection team when ready." });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      response.status(409).json({ error: "This pickup request has already been accepted." });
      return;
    }
    next(error);
  }
});

municipalRequestsAddonRouter.post("/pickups/:id/decline", authenticate, requireRole("ADMIN"), (_request, response) => {
  response.status(409).json({ error: "Public pickup requests must be accepted; declining is disabled." });
});
