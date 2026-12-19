import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../auth";
import { prisma } from "../db";
import { routeParam } from "./utils";

export const accountRouter = Router();

accountRouter.get("/profile", authenticate, async (request, response, next) => {
  try {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: request.user!.id },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        pointsBalance: true,
        leaderboardOptIn: true,
        createdAt: true,
        addresses: { orderBy: { createdAt: "desc" }, take: 20 }
      }
    });
    response.json({ user });
  } catch (error) {
    next(error);
  }
});

accountRouter.patch("/profile", authenticate, async (request, response, next) => {
  const parsed = z.object({
    fullName: z.string().trim().min(2).max(100).optional(),
    leaderboardOptIn: z.boolean().optional()
  }).refine((value) => Object.keys(value).length > 0).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter a valid profile name." });
    return;
  }
  if (parsed.data.leaderboardOptIn !== undefined && request.user!.role !== "HOUSEHOLD") {
    response.status(403).json({ error: "Only household accounts can opt into the leaderboard." });
    return;
  }
  try {
    const user = await prisma.user.update({
      where: { id: request.user!.id },
      data: parsed.data,
      select: { id: true, fullName: true, email: true, role: true, pointsBalance: true, leaderboardOptIn: true, createdAt: true }
    });
    response.json({ user });
  } catch (error) {
    next(error);
  }
});

accountRouter.get("/notifications", authenticate, async (request, response, next) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId: request.user!.id },
      orderBy: { createdAt: "desc" },
      take: 100
    });
    response.json({ notifications });
  } catch (error) {
    next(error);
  }
});

accountRouter.patch("/notifications/:id/read", authenticate, async (request, response, next) => {
  try {
    const updated = await prisma.notification.updateMany({
      where: { id: routeParam(request, "id"), userId: request.user!.id },
      data: { readAt: new Date() }
    });
    if (!updated.count) {
      response.status(404).json({ error: "Notification not found." });
      return;
    }
    response.json({ message: "Notification marked as read." });
  } catch (error) {
    next(error);
  }
});
