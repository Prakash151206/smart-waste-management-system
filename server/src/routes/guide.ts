import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { searchWasteGuide } from "../services/wasteGuide";

export const guideRouter = Router();

guideRouter.get("/categories", async (_request, response, next) => {
  try {
    const categories = await prisma.wasteCategory.findMany({ orderBy: { name: "asc" } });
    response.json({ categories });
  } catch (error) {
    next(error);
  }
});

guideRouter.get("/", async (request, response, next) => {
  const parsed = z.object({
    q: z.string().trim().max(100).optional(),
    categoryId: z.string().min(1).optional()
  }).safeParse(request.query);
  if (!parsed.success) {
    response.status(400).json({ error: "Invalid waste guide search." });
    return;
  }
  try {
    const items = await searchWasteGuide(parsed.data.q, parsed.data.categoryId);
    response.json({ items });
  } catch (error) {
    next(error);
  }
});
