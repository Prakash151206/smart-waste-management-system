import { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { authenticate, requireRole } from "../../auth";
import { prisma } from "../../db";
import { routeParam } from "../../routes/utils";

export const feedbackAddonRouter = Router();

feedbackAddonRouter.get("/:pickupId", authenticate, requireRole("HOUSEHOLD"), async (request, response, next) => {
  try {
    const pickupId = routeParam(request, "pickupId");
    const pickup = await prisma.pickupRequest.findFirst({
      where: { id: pickupId, householdId: request.user!.id, status: "VERIFIED" },
      select: { id: true }
    });
    if (!pickup) {
      response.status(404).json({ error: "Verified pickup not found." });
      return;
    }
    const feedback = await prisma.pickupFeedback.findUnique({
      where: { pickupRequestId: pickup.id },
      select: { id: true, rating: true, comment: true, createdAt: true }
    });
    response.json({ feedback });
  } catch (error) {
    next(error);
  }
});

feedbackAddonRouter.post("/:pickupId", authenticate, requireRole("HOUSEHOLD"), async (request, response, next) => {
  const parsed = z.object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(1000).optional()
  }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter a rating from 1 to 5 and a comment of up to 1000 characters." });
    return;
  }

  try {
    const pickupId = routeParam(request, "pickupId");
    const pickup = await prisma.pickupRequest.findFirst({
      where: { id: pickupId, householdId: request.user!.id, status: "VERIFIED" },
      select: { id: true }
    });
    if (!pickup) {
      response.status(404).json({ error: "Verified pickup not found." });
      return;
    }
    const feedback = await prisma.pickupFeedback.create({
      data: {
        pickupRequestId: pickup.id,
        householdId: request.user!.id,
        rating: parsed.data.rating,
        comment: parsed.data.comment || null
      },
      select: { id: true, rating: true, comment: true, createdAt: true }
    });
    response.status(201).json({ feedback });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      response.status(409).json({ error: "Feedback has already been submitted for this pickup." });
      return;
    }
    next(error);
  }
});
