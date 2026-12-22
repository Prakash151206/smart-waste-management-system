import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { authenticate, requireRole } from "../auth";
import { prisma } from "../db";
import { routeParam } from "./utils";

export const adminRouter = Router();

const accountUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email().max(254).optional(),
  role: z.enum(["USER", "MUNICIPAL", "ADMIN"]).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(8).max(72).optional(),
  municipalOfficeId: z.string().nullable().optional()
});

const officeSchema = z.object({
  name: z.string().trim().min(2).max(120),
  department: z.string().trim().min(2).max(120),
  address: z.string().trim().min(3).max(300),
  phone: z.string().trim().min(7).max(30),
  email: z.string().trim().email().max(254),
  isActive: z.boolean().optional()
});

function validDate(value: string) {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value;
}

const reportFilter = z.object({
  from: z.string().refine(validDate, "Use a real calendar date.").optional(),
  to: z.string().refine(validDate, "Use a real calendar date.").optional(),
  area: z.string().trim().max(100).optional()
});

function reportWhere(from?: string, to?: string, area?: string) {
  const requestedDate: { gte?: Date; lt?: Date } = {};
  if (from) requestedDate.gte = new Date(`${from}T00:00:00.000Z`);
  if (to) requestedDate.lt = new Date(new Date(`${to}T00:00:00.000Z`).getTime() + 86400000);
  return {
    ...(Object.keys(requestedDate).length ? { requestedDate } : {}),
    ...(area ? { address: { area } } : {})
  };
}

function escapeCsv(value: string | number) {
  let text = String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

async function getReportData(from?: string, to?: string, area?: string) {
  const pickupFilter = reportWhere(from, to, area);
  const [totalPickups, pendingRequests, activeHouseholds, groupedWeights, categories] = await Promise.all([
    prisma.pickupRequest.count({ where: pickupFilter }),
    prisma.pickupRequest.count({ where: { ...pickupFilter, status: { in: ["REQUESTED", "ASSIGNED"] } } }),
    prisma.user.count({
      where: {
        role: "USER",
        householdPickups: { some: pickupFilter }
      }
    }),
    prisma.pickupItem.groupBy({
      by: ["wasteCategoryId"],
      where: {
        verifiedWeightKg: { not: null },
        pickupRequest: { ...pickupFilter, status: "VERIFIED" }
      },
      _sum: { verifiedWeightKg: true }
    }),
    prisma.wasteCategory.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } })
  ]);
  const weightsByCategory = new Map(groupedWeights.map((entry) => [entry.wasteCategoryId, entry._sum.verifiedWeightKg ?? 0]));
  const collectedByCategory = categories.map((category) => ({
    category: category.name,
    kilograms: weightsByCategory.get(category.id) ?? 0
  }));
  return {
    totalPickups,
    pendingRequests,
    activeHouseholds,
    totalKg: collectedByCategory.reduce((sum, item) => sum + item.kilograms, 0),
    collectedByCategory
  };
}

adminRouter.get("/reports", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  const parsed = reportFilter.safeParse(request.query);
  if (!parsed.success || (parsed.data.from && parsed.data.to && parsed.data.from > parsed.data.to)) {
    response.status(400).json({ error: "Use a valid date range and area." });
    return;
  }
  try {
    response.json(await getReportData(parsed.data.from, parsed.data.to, parsed.data.area));
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/reports.csv", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  const parsed = reportFilter.safeParse(request.query);
  if (!parsed.success || (parsed.data.from && parsed.data.to && parsed.data.from > parsed.data.to)) {
    response.status(400).json({ error: "Use a valid date range and area." });
    return;
  }
  try {
    const report = await getReportData(parsed.data.from, parsed.data.to, parsed.data.area);
    const rows = [
      ["Metric", "Value"],
      ["Total pickups", report.totalPickups],
      ["Pending requests", report.pendingRequests],
      ["Active households", report.activeHouseholds],
      ["Verified kilograms", report.totalKg.toFixed(2)],
      ["Category", "Verified kilograms"],
      ...report.collectedByCategory.map((item) => [item.category, item.kilograms.toFixed(2)])
    ];
    response
      .type("text/csv")
      .setHeader("Content-Disposition", 'attachment; filename="recycleconnect-report.csv"')
      .send(rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n"));
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/users", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  const role = request.query.role;
  if (role !== undefined && !["USER", "MUNICIPAL", "ADMIN"].includes(String(role))) {
    response.status(400).json({ error: "Invalid user role filter." });
    return;
  }
  try {
    const users = await prisma.user.findMany({
      where: role ? { role: String(role) } : {},
      select: { id: true, fullName: true, email: true, role: true, isActive: true, pointsBalance: true, municipalOfficeId: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 500
    });
    response.json({ users });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/summary", authenticate, requireRole("ADMIN"), async (_request, response, next) => {
  try {
    const grouped = await prisma.user.groupBy({ by: ["role"], _count: { _all: true } });
    response.json({
      usersByRole: Object.fromEntries(grouped.map((entry) => [entry.role, entry._count._all]))
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.patch("/users/:id/active", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  const parsed = z.object({ isActive: z.boolean() }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Choose an active or inactive account state." });
    return;
  }
  const id = routeParam(request, "id");
  if (id === request.user!.id && !parsed.data.isActive) {
    response.status(409).json({ error: "You cannot deactivate your own administrator account." });
    return;
  }
  try {
    const updated = await prisma.user.updateMany({ where: { id }, data: { isActive: parsed.data.isActive } });
    if (!updated.count) {
      response.status(404).json({ error: "User not found." });
      return;
    }
    response.json({ message: parsed.data.isActive ? "Account activated." : "Account deactivated." });
  } catch (error) {
    next(error);
  }
});

adminRouter.patch("/users/:id", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  const parsed = accountUpdateSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Invalid account details." });
    return;
  }
  const id = routeParam(request, "id");
  if (id === request.user!.id && parsed.data.role && parsed.data.role !== "ADMIN") {
    response.status(409).json({ error: "You cannot change your own administrator role." });
    return;
  }
  if (id === request.user!.id && parsed.data.isActive === false) {
    response.status(409).json({ error: "You cannot deactivate your own administrator account." });
    return;
  }
  try {
    const passwordHash = parsed.data.password ? await bcrypt.hash(parsed.data.password, 12) : undefined;
    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(parsed.data.fullName ? { fullName: parsed.data.fullName } : {}),
        ...(parsed.data.email ? { email: parsed.data.email.toLowerCase() } : {}),
        ...(parsed.data.role ? { role: parsed.data.role } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        ...(passwordHash ? { passwordHash } : {}),
          ...(parsed.data.municipalOfficeId !== undefined ? { municipalOfficeId: parsed.data.municipalOfficeId } : {})
      },
      select: { id: true, fullName: true, email: true, role: true, isActive: true }
    });
    response.json({ user: updated, message: "User account updated." });
  } catch (error) {
    if (error instanceof z.ZodError) {
      response.status(400).json({ error: "Invalid account details." });
      return;
    }
    if (error instanceof Error && "code" in error && error.code === "P2002") {
      response.status(409).json({ error: "An account with this email already exists." });
      return;
    }
    next(error);
  }
});

adminRouter.delete("/users/:id", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  const id = routeParam(request, "id");
  if (id === request.user!.id) {
    response.status(409).json({ error: "You cannot delete your own administrator account." });
    return;
  }
  try {
    await prisma.user.delete({ where: { id } });
    response.json({ message: "User account deleted." });
  } catch (error) {
    if (error instanceof Error && "code" in error && (error.code === "P2003" || error.code === "P2014")) {
      response.status(409).json({ error: "This account has connected records. Deactivate it instead." });
      return;
    }
    next(error);
  }
});

adminRouter.get("/offices", authenticate, requireRole("ADMIN"), async (_request, response, next) => {
  try {
    const offices = await prisma.municipalOffice.findMany({
      include: { _count: { select: { users: true } } },
      orderBy: { name: "asc" }
    });
    response.json({ offices });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/offices", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  const parsed = officeSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter valid municipal office details." });
    return;
  }
  try {
    const office = await prisma.municipalOffice.create({ data: parsed.data });
    response.status(201).json({ office, message: "Municipal office added." });
  } catch (error) {
    next(error);
  }
});

adminRouter.patch("/offices/:id", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  const parsed = officeSchema.partial().safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter valid municipal office details." });
    return;
  }
  try {
    const office = await prisma.municipalOffice.update({
      where: { id: routeParam(request, "id") },
      data: parsed.data
    });
    response.json({ office, message: "Municipal office updated." });
  } catch (error) {
    next(error);
  }
});

adminRouter.delete("/offices/:id", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  try {
    await prisma.municipalOffice.delete({ where: { id: routeParam(request, "id") } });
    response.json({ message: "Municipal office deleted." });
  } catch (error) {
    next(error);
  }
});

adminRouter.patch("/categories/:id/rate", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  const parsed = z.object({ pointRate: z.number().min(0).max(1000) }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Point rate must be between 0 and 1000 points per kilogram." });
    return;
  }
  try {
    const updated = await prisma.wasteCategory.updateMany({
      where: { id: routeParam(request, "id") },
      data: { pointRate: parsed.data.pointRate }
    });
    if (!updated.count) {
      response.status(404).json({ error: "Waste category not found." });
      return;
    }
    response.json({ message: "Point rate updated." });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/collectors", authenticate, requireRole("ADMIN"), async (_request, response, next) => {
  try {
    const collectors = await prisma.user.findMany({
      where: { role: "MUNICIPAL" },
      select: { id: true, fullName: true, email: true },
      orderBy: { fullName: "asc" }
    });
    response.json({ collectors });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/centers", authenticate, requireRole("ADMIN"), async (_request, response, next) => {
  try {
    const centers = await prisma.recyclingCenter.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
    response.json({ centers });
  } catch (error) {
    next(error);
  }
});

