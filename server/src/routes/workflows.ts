import { Router } from "express";
import { z } from "zod";
import { authenticate, requireRole } from "../auth";
import { prisma } from "../db";
import { PickupConflict } from "./pickups";
import { routeParam } from "./utils";

export const workflowRouter = Router();

workflowRouter.post("/admin/pickups/:id/assign", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  const parsed = z.object({
    collectorId: z.string().min(1),
    recyclingCenterId: z.string().min(1)
  }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Select a collector and recycling center." });
    return;
  }
  try {
    const [collector, center, pickup] = await Promise.all([
      prisma.user.findFirst({ where: { id: parsed.data.collectorId, role: "MUNICIPAL", isActive: true }, select: { id: true, fullName: true } }),
      prisma.recyclingCenter.findFirst({
        where: { id: parsed.data.recyclingCenterId, manager: { isActive: true } },
        select: { id: true, name: true, managerId: true }
      }),
      prisma.pickupRequest.findUnique({ where: { id: routeParam(request, "id") }, select: { id: true, status: true, householdId: true } })
    ]);
    if (!collector || !center) {
      response.status(400).json({ error: "Choose an existing collector and recycling center." });
      return;
    }
    if (!pickup || !["REQUESTED", "ASSIGNED"].includes(pickup.status)) {
      response.status(409).json({ error: "Only requested pickups can be assigned or reassigned." });
      return;
    }

    await prisma.$transaction(async (transaction) => {
      const changed = await transaction.pickupRequest.updateMany({
        where: { id: pickup.id, status: { in: ["REQUESTED", "ASSIGNED"] } },
        data: {
          status: "ASSIGNED",
          assignedCollectorId: collector.id,
          recyclingCenterId: center.id
        }
      });
      if (!changed.count) throw new PickupConflict("This pickup has already moved to another status.");
      await transaction.statusHistory.create({
        data: { pickupRequestId: pickup.id, status: "ASSIGNED", actorId: request.user!.id, note: `Assigned to ${collector.fullName} and ${center.name}.` }
      });
      await transaction.notification.createMany({
        data: [
          { userId: pickup.householdId, title: "Collector assigned", message: `${collector.fullName} has been assigned to your pickup.` },
          { userId: collector.id, title: "New pickup assigned", message: `You have a pickup to collect for ${center.name}.` },
          ...(center.managerId ? [{ userId: center.managerId, title: "Pickup assigned to your center", message: `A pickup has been assigned to ${center.name}.` }] : [])
        ]
      });
    });
    response.json({ message: "Pickup assigned." });
  } catch (error) {
    if (error instanceof PickupConflict) {
      response.status(409).json({ error: error.message });
      return;
    }
    next(error);
  }
});

workflowRouter.get("/center/materials", authenticate, requireRole("MUNICIPAL"), async (request, response, next) => {
  try {
    const center = await prisma.recyclingCenter.findUnique({
      where: { managerId: request.user!.id },
      include: { acceptedMaterials: { include: { wasteCategory: true } } }
    });
    if (!center) {
      response.status(404).json({ error: "No recycling center is linked to this account." });
      return;
    }
    response.json({ center, categories: await prisma.wasteCategory.findMany({ orderBy: { name: "asc" } }) });
  } catch (error) {
    next(error);
  }
});

workflowRouter.put("/center/materials", authenticate, requireRole("MUNICIPAL"), async (request, response, next) => {
  const parsed = z.object({ categoryIds: z.array(z.string().min(1)).max(7) }).safeParse(request.body);
  if (!parsed.success || new Set(parsed.data.categoryIds).size !== parsed.data.categoryIds.length) {
    response.status(400).json({ error: "Select valid, unique materials." });
    return;
  }
  try {
    const center = await prisma.recyclingCenter.findUnique({ where: { managerId: request.user!.id } });
    if (!center) {
      response.status(404).json({ error: "No recycling center is linked to this account." });
      return;
    }
    const categories = await prisma.wasteCategory.findMany({ where: { id: { in: parsed.data.categoryIds } }, select: { id: true } });
    if (categories.length !== parsed.data.categoryIds.length) {
      response.status(400).json({ error: "One or more selected waste categories are invalid." });
      return;
    }
    await prisma.$transaction([
      prisma.centerMaterial.deleteMany({ where: { recyclingCenterId: center.id } }),
      ...parsed.data.categoryIds.map((wasteCategoryId) => prisma.centerMaterial.create({
        data: { recyclingCenterId: center.id, wasteCategoryId }
      }))
    ]);
    response.json({ message: "Accepted materials updated." });
  } catch (error) {
    next(error);
  }
});

workflowRouter.get("/center/pickups", authenticate, requireRole("MUNICIPAL"), async (request, response, next) => {
  try {
    const center = await prisma.recyclingCenter.findUnique({ where: { managerId: request.user!.id } });
    if (!center) {
      response.status(404).json({ error: "No recycling center is linked to this account." });
      return;
    }
    const pickups = await prisma.pickupRequest.findMany({
      where: { recyclingCenterId: center.id, status: { in: ["COLLECTED", "VERIFIED"] } },
      include: {
        address: true,
        household: { select: { fullName: true, email: true } },
        items: { include: { wasteCategory: true } },
        history: { orderBy: { createdAt: "asc" } }
      },
      orderBy: { updatedAt: "desc" },
      take: 200
    });
    response.json({ pickups, center });
  } catch (error) {
    next(error);
  }
});

workflowRouter.post("/center/pickups/:id/verify", authenticate, requireRole("MUNICIPAL"), async (request, response, next) => {
  const parsed = z.object({
    items: z.array(z.object({ id: z.string().min(1), verifiedWeightKg: z.number().min(0).max(500) })).min(1).max(7)
  }).safeParse(request.body);
  if (!parsed.success || new Set(parsed.data.items.map((item) => item.id)).size !== parsed.data.items.length) {
    response.status(400).json({ error: "Enter a valid verified weight for each waste category." });
    return;
  }
  try {
    const center = await prisma.recyclingCenter.findUnique({
      where: { managerId: request.user!.id },
      include: { acceptedMaterials: true }
    });
    const pickup = center ? await prisma.pickupRequest.findFirst({
      where: { id: routeParam(request, "id"), recyclingCenterId: center.id, status: "COLLECTED" },
      include: { items: { include: { wasteCategory: true } } }
    }) : null;
    if (!center || !pickup) {
      response.status(404).json({ error: "Collected pickup not found for this center." });
      return;
    }
    const submittedIds = new Set(parsed.data.items.map((item) => item.id));
    if (pickup.items.length !== submittedIds.size || pickup.items.some((item) => !submittedIds.has(item.id))) {
      response.status(400).json({ error: "Provide a verified weight for every waste category in this pickup." });
      return;
    }
    const acceptedIds = new Set(center.acceptedMaterials.map((material) => material.wasteCategoryId));
    if (pickup.items.some((item) => !acceptedIds.has(item.wasteCategoryId))) {
      response.status(409).json({ error: "This center no longer accepts one or more items in the pickup." });
      return;
    }
    const totalPoints = pickup.items.reduce((sum, item) => {
      const verified = parsed.data.items.find((entry) => entry.id === item.id)!;
      return sum + verified.verifiedWeightKg * item.wasteCategory.pointRate;
    }, 0);

    await prisma.$transaction(async (transaction) => {
      const changed = await transaction.pickupRequest.updateMany({
        where: { id: pickup.id, recyclingCenterId: center.id, status: "COLLECTED" },
        data: { status: "VERIFIED" }
      });
      if (!changed.count) throw new PickupConflict("This pickup has already been verified.");
      for (const item of parsed.data.items) {
        await transaction.pickupItem.update({
          where: { id: item.id },
          data: { verifiedWeightKg: item.verifiedWeightKg }
        });
      }
      await transaction.statusHistory.create({
        data: { pickupRequestId: pickup.id, status: "VERIFIED", actorId: request.user!.id, note: `Center verification awarded ${totalPoints.toFixed(2)} points.` }
      });
      await transaction.pointsTransaction.create({
        data: {
          userId: pickup.householdId,
          pickupRequestId: pickup.id,
          type: "PICKUP_REWARD",
          points: totalPoints,
          description: `Verified recycling from pickup ${pickup.id}`
        }
      });
      await transaction.user.update({
        where: { id: pickup.householdId },
        data: { pointsBalance: { increment: totalPoints } }
      });
      await transaction.notification.create({
        data: {
          userId: pickup.householdId,
          title: "Pickup verified",
          message: `The center verified your recycling. You earned ${totalPoints.toFixed(2)} points.`
        }
      });
    });
    response.json({ message: "Pickup verified.", pointsAwarded: totalPoints });
  } catch (error) {
    if (error instanceof PickupConflict) {
      response.status(409).json({ error: error.message });
      return;
    }
    next(error);
  }
});
