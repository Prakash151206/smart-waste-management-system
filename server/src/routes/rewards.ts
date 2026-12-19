import { Router } from "express";
import { z } from "zod";
import { authenticate, requireRole } from "../auth";
import { prisma } from "../db";
import { routeParam } from "./utils";

export const rewardsRouter = Router();

rewardsRouter.get("/", authenticate, async (request, response, next) => {
  try {
    const [rewards, user] = await Promise.all([
      prisma.reward.findMany({
        where: request.user!.role === "ADMIN" ? {} : { active: true },
        orderBy: [{ active: "desc" }, { pointsCost: "asc" }]
      }),
      prisma.user.findUniqueOrThrow({
        where: { id: request.user!.id },
        select: { pointsBalance: true }
      })
    ]);
    response.json({ rewards, pointsBalance: user.pointsBalance });
  } catch (error) {
    next(error);
  }
});

rewardsRouter.get("/ledger", authenticate, async (request, response, next) => {
  try {
    const transactions = await prisma.pointsTransaction.findMany({
      where: { userId: request.user!.id },
      include: { pickupRequest: { select: { id: true, requestedDate: true } }, redemption: { include: { reward: true } } },
      orderBy: { createdAt: "desc" },
      take: 200
    });
    response.json({ transactions });
  } catch (error) {
    next(error);
  }
});

rewardsRouter.get("/leaderboard", authenticate, requireRole("HOUSEHOLD"), async (request, response, next) => {
  try {
    const participants = await prisma.user.findMany({
      where: { role: "HOUSEHOLD", leaderboardOptIn: true },
      select: { id: true, fullName: true, pointsBalance: true },
      orderBy: [{ pointsBalance: "desc" }, { fullName: "asc" }],
      take: 50
    });
    response.json({ participants: participants.map((participant, index) => ({ ...participant, rank: index + 1 })) });
  } catch (error) {
    next(error);
  }
});

rewardsRouter.get("/redemptions", authenticate, async (request, response, next) => {
  try {
    const redemptions = await prisma.redemption.findMany({
      where: { userId: request.user!.id },
      include: { reward: true },
      orderBy: { createdAt: "desc" },
      take: 200
    });
    response.json({ redemptions });
  } catch (error) {
    next(error);
  }
});

rewardsRouter.post("/:id/redeem", authenticate, requireRole("HOUSEHOLD"), async (request, response, next) => {
  try {
    const result = await prisma.$transaction(async (transaction) => {
      const reward = await transaction.reward.findFirst({ where: { id: routeParam(request, "id"), active: true } });
      if (!reward) {
        return { error: "Reward not found.", status: 404 as const };
      }
      const deduction = await transaction.user.updateMany({
        where: { id: request.user!.id, pointsBalance: { gte: reward.pointsCost } },
        data: { pointsBalance: { decrement: reward.pointsCost } }
      });
      if (!deduction.count) {
        return { error: "You do not have enough points for this reward.", status: 409 as const };
      }
      const redemption = await transaction.redemption.create({
        data: { userId: request.user!.id, rewardId: reward.id, points: reward.pointsCost }
      });
      await transaction.pointsTransaction.create({
        data: {
          userId: request.user!.id,
          redemptionId: redemption.id,
          type: "REDEMPTION",
          points: -reward.pointsCost,
          description: `Redeemed ${reward.name}`
        }
      });
      await transaction.notification.create({
        data: { userId: request.user!.id, title: "Reward redeemed", message: `Your ${reward.name} redemption is being processed.` }
      });
      return { redemption, status: 201 as const };
    });
    if ("error" in result) {
      response.status(result.status).json({ error: result.error });
      return;
    }
    response.status(201).json({ redemption: result.redemption });
  } catch (error) {
    next(error);
  }
});

rewardsRouter.post("/", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().min(2).max(500),
    pointsCost: z.number().int().positive().max(1000000),
    active: z.boolean().optional()
  }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter a reward name, description, and positive points cost." });
    return;
  }
  try {
    const reward = await prisma.reward.create({ data: parsed.data });
    response.status(201).json({ reward });
  } catch (error) {
    next(error);
  }
});

rewardsRouter.patch("/:id", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().min(2).max(500).optional(),
    pointsCost: z.number().int().positive().max(1000000).optional(),
    active: z.boolean().optional()
  }).refine((value) => Object.keys(value).length > 0).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter one or more valid reward updates." });
    return;
  }
  try {
    const updated = await prisma.reward.updateMany({ where: { id: routeParam(request, "id") }, data: parsed.data });
    if (!updated.count) {
      response.status(404).json({ error: "Reward not found." });
      return;
    }
    response.json({ message: "Reward updated." });
  } catch (error) {
    next(error);
  }
});
