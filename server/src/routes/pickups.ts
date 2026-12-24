import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import { z } from "zod";
import { authenticate } from "../auth";
import { prisma } from "../db";
import type { AuthenticatedUser } from "../types";
import { routeParam } from "./utils";

export const pickupRouter = Router();
export const timeSlots = ["08:00-10:00", "10:00-12:00", "12:00-14:00", "14:00-16:00"] as const;
const dailySlotCapacity = 8;
const uploadDirectory = path.resolve(process.cwd(), "uploads");

const addressSchema = z.object({
  label: z.string().trim().min(1).max(60),
  street: z.string().trim().min(3).max(160),
  area: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(100),
  postalCode: z.string().trim().min(3).max(20),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional()
});

const pickupSchema = z.object({
  requestedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeSlot: z.enum(timeSlots),
  estimatedWeightKg: z.number().positive().max(500),
  notes: z.string().trim().max(1000).optional(),
  addressId: z.string().min(1).optional(),
  address: addressSchema.optional(),
  location: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }),
  categoryIds: z.array(z.string().min(1)).min(1).max(7)
}).refine((value) => Boolean(value.addressId || value.address), {
  path: ["address"],
  message: "Choose a saved address or enter a new one."
});

function dayRange(date: string) {
  const start = new Date(`${date}T00:00:00.000Z`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

function isValidFutureDate(date: string) {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date &&
    date >= new Date().toISOString().slice(0, 10);
}

export async function isSlotAvailable(date: string, timeSlot: string, area: string, excludeId?: string) {
  const capacity = await prisma.pickupSlotCapacity.findUnique({ where: { date_area_timeSlot: { date, area, timeSlot } } });
  const reservation = excludeId
    ? await prisma.pickupSlotReservation.findUnique({ where: { pickupId: excludeId } })
    : null;
  const reserved = (capacity?.bookedCount ?? 0) - (reservation?.date === date && reservation.area === area && reservation.timeSlot === timeSlot ? 1 : 0);
  return reserved < dailySlotCapacity;
}

async function claimSlotCapacity(transaction: Prisma.TransactionClient, date: string, timeSlot: string, area: string) {
  await transaction.pickupSlotCapacity.upsert({
    where: { date_area_timeSlot: { date, area, timeSlot } },
    update: {},
    create: { date, area, timeSlot }
  });
  const reserved = await transaction.pickupSlotCapacity.updateMany({
    where: { date, area, timeSlot, bookedCount: { lt: dailySlotCapacity } },
    data: { bookedCount: { increment: 1 } }
  });
  if (!reserved.count) {
    throw new SlotFullConflict();
  }
}

async function reserveSlot(transaction: Prisma.TransactionClient, date: string, timeSlot: string, area: string, pickupId: string) {
  await claimSlotCapacity(transaction, date, timeSlot, area);
  await transaction.pickupSlotReservation.create({ data: { date, area, timeSlot, pickupId } });
}

async function moveSlot(transaction: Prisma.TransactionClient, oldDate: string, oldSlot: string, area: string, newDate: string, newSlot: string, pickupId: string) {
  await claimSlotCapacity(transaction, newDate, newSlot, area);
  const reservation = await transaction.pickupSlotReservation.updateMany({
    where: { pickupId, date: oldDate, timeSlot: oldSlot, area },
    data: { date: newDate, timeSlot: newSlot }
  });
  if (!reservation.count) throw new PickupConflict("This pickup no longer has a reserved time slot.");
  await transaction.pickupSlotCapacity.updateMany({
    where: { date: oldDate, area, timeSlot: oldSlot, bookedCount: { gt: 0 } },
    data: { bookedCount: { decrement: 1 } }
  });
}

async function releaseSlot(transaction: Prisma.TransactionClient, date: string, timeSlot: string, area: string, pickupId: string) {
  const removed = await transaction.pickupSlotReservation.deleteMany({ where: { date, area, timeSlot, pickupId } });
  if (removed.count) {
    await transaction.pickupSlotCapacity.updateMany({
      where: { date, area, timeSlot, bookedCount: { gt: 0 } },
      data: { bookedCount: { decrement: 1 } }
    });
  }
}

function publicPickupQuery() {
  return {
    address: true,
    items: { include: { wasteCategory: true } },
    history: { orderBy: { createdAt: "asc" as const }, include: { actor: { select: { fullName: true } } } },
    household: { select: { id: true, fullName: true, email: true } },
    assignedCollector: { select: { id: true, fullName: true, email: true } },
    recyclingCenter: { select: { id: true, name: true, managerId: true } }
  };
}

async function findAccessiblePickup(id: string, user: AuthenticatedUser) {
  const pickup = await prisma.pickupRequest.findUnique({
    where: { id },
    include: publicPickupQuery()
  });
  if (!pickup) return null;
  const authorized =
    user.role === "ADMIN" ||
    (user.role === "USER" && pickup.householdId === user.id) ||
    (user.role === "MUNICIPAL" && (pickup.assignedCollectorId === user.id || pickup.recyclingCenter?.managerId === user.id));
  return authorized ? pickup : null;
}

pickupRouter.get("/categories", async (_request, response, next) => {
  try {
    const categories = await prisma.wasteCategory.findMany({ orderBy: { name: "asc" } });
    response.json({ categories });
  } catch (error) {
    next(error);
  }
});

pickupRouter.get("/availability", async (request, response, next) => {
  const querySchema = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    area: z.string().trim().min(2).max(100)
  });
  const parsed = querySchema.safeParse(request.query);
  if (!parsed.success || !isValidFutureDate(parsed.data.date)) {
    response.status(400).json({ error: "Choose a valid date from today onward and a service area." });
    return;
  }
  try {
    const slots = await Promise.all(timeSlots.map(async (timeSlot) => ({
      timeSlot,
      available: await isSlotAvailable(parsed.data.date, timeSlot, parsed.data.area)
    })));
    response.json({ slots });
  } catch (error) {
    next(error);
  }
});

pickupRouter.post("/", authenticate, async (request, response, next) => {
  if (request.user?.role !== "USER") {
    response.status(403).json({ error: "Only household accounts can request a pickup." });
    return;
  }
  const parsed = pickupSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Invalid pickup details.", details: parsed.error.flatten() });
    return;
  }
  if (!isValidFutureDate(parsed.data.requestedDate)) {
    response.status(400).json({ error: "Pickup dates cannot be in the past." });
    return;
  }

  try {
    const categories = await prisma.wasteCategory.findMany({
      where: { id: { in: parsed.data.categoryIds } },
      select: { id: true }
    });
    if (categories.length !== new Set(parsed.data.categoryIds).size) {
      response.status(400).json({ error: "One or more selected waste categories are invalid." });
      return;
    }
    const savedAddress = parsed.data.addressId
      ? await prisma.address.findFirst({ where: { id: parsed.data.addressId, userId: request.user.id } })
      : null;
    if (parsed.data.addressId && !savedAddress) {
      response.status(404).json({ error: "Saved address not found." });
      return;
    }
    const area = savedAddress?.area ?? parsed.data.address!.area;
    if (!(await isSlotAvailable(parsed.data.requestedDate, parsed.data.timeSlot, area))) {
      response.status(409).json({ error: "That time slot is full for this area. Choose another slot." });
      return;
    }

    const { start: requestedDate } = dayRange(parsed.data.requestedDate);
    const pickup = await prisma.$transaction(async (transaction) => {
      const address = savedAddress
        ? await transaction.address.update({
          where: { id: savedAddress.id },
          data: { latitude: parsed.data.location.latitude, longitude: parsed.data.location.longitude }
        })
        : await transaction.address.create({
          data: {
            ...parsed.data.address!,
            latitude: parsed.data.location.latitude,
            longitude: parsed.data.location.longitude,
            userId: request.user!.id
          }
        });
      const created = await transaction.pickupRequest.create({
        data: {
          requestedDate,
          timeSlot: parsed.data.timeSlot,
          estimatedWeightKg: parsed.data.estimatedWeightKg,
          notes: parsed.data.notes,
          householdId: request.user!.id,
          addressId: address.id,
          items: { create: parsed.data.categoryIds.map((wasteCategoryId) => ({ wasteCategoryId })) },
          history: { create: { status: "REQUESTED", actorId: request.user!.id, note: "Pickup request created." } }
        },
        include: publicPickupQuery()
      });
      await reserveSlot(transaction, parsed.data.requestedDate, parsed.data.timeSlot, area, created.id);
      await transaction.notification.create({
        data: {
          userId: request.user!.id,
          title: "Pickup requested",
          message: `Your pickup request for ${parsed.data.requestedDate} has been received.`
        }
      });
      return created;
    });
    response.status(201).json({ pickup });
  } catch (error) {
    if (error instanceof SlotFullConflict) {
      response.status(409).json({ error: "That time slot is full for this area. Choose another slot." });
      return;
    }
    next(error);
  }
});

pickupRouter.get("/", authenticate, async (request, response, next) => {
  const user = request.user!;
  try {
    const where = user.role === "USER"
      ? { householdId: user.id }
      : user.role === "MUNICIPAL"
        ? { assignedCollectorId: user.id }
        : {};
    const pickups = await prisma.pickupRequest.findMany({
      where,
      include: publicPickupQuery(),
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      take: 200
    });
    response.json({ pickups });
  } catch (error) {
    next(error);
  }
});

pickupRouter.get("/:id/photo", authenticate, async (request, response, next) => {
  try {
    const pickup = await findAccessiblePickup(routeParam(request, "id"), request.user!);
    if (!pickup) {
      response.status(404).json({ error: "Pickup not found." });
      return;
    }
    if (!pickup.photoPath) {
      response.status(404).json({ error: "This pickup has no photo." });
      return;
    }
    response.sendFile(path.join(uploadDirectory, pickup.photoPath), (error) => {
      if (error) next(error);
    });
  } catch (error) {
    next(error);
  }
});

pickupRouter.get("/:id/completion-photo", authenticate, async (request, response, next) => {
  try {
    const pickup = await findAccessiblePickup(routeParam(request, "id"), request.user!);
    if (!pickup) {
      response.status(404).json({ error: "Pickup not found." });
      return;
    }
    if (!pickup.completionPhotoPath) {
      response.status(404).json({ error: "This task has no completion photo." });
      return;
    }
    response.sendFile(path.join(uploadDirectory, pickup.completionPhotoPath), (error) => {
      if (error) next(error);
    });
  } catch (error) {
    next(error);
  }
});

pickupRouter.get("/:id", authenticate, async (request, response, next) => {
  try {
    const pickup = await findAccessiblePickup(routeParam(request, "id"), request.user!);
    if (!pickup) {
      response.status(404).json({ error: "Pickup not found." });
      return;
    }
    response.json({ pickup });
  } catch (error) {
    next(error);
  }
});

pickupRouter.patch("/:id/reschedule", authenticate, async (request, response, next) => {
  if (request.user?.role !== "USER") {
    response.status(403).json({ error: "Only the household can reschedule this pickup." });
    return;
  }
  const parsed = z.object({
    requestedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timeSlot: z.enum(timeSlots)
  }).safeParse(request.body);
  if (!parsed.success || !isValidFutureDate(parsed.data.requestedDate)) {
    response.status(400).json({ error: "Choose a valid date from today onward and an available time slot." });
    return;
  }
  try {
    const current = await prisma.pickupRequest.findFirst({
      where: { id: routeParam(request, "id"), householdId: request.user.id }
    });
    if (!current) {
      response.status(404).json({ error: "Pickup not found." });
      return;
    }
    if (!["REQUESTED", "ASSIGNED"].includes(current.status)) {
      response.status(409).json({ error: "A pickup cannot be rescheduled after the collector is on the way." });
      return;
    }
    const address = await prisma.address.findUniqueOrThrow({ where: { id: current.addressId } });
    const { start: requestedDate } = dayRange(parsed.data.requestedDate);
    const pickup = await prisma.$transaction(async (transaction) => {
      const currentDate = current.requestedDate.toISOString().slice(0, 10);
      const updated = await transaction.pickupRequest.updateMany({
        where: { id: current.id, status: { in: ["REQUESTED", "ASSIGNED"] } },
        data: { requestedDate, timeSlot: parsed.data.timeSlot }
      });
      if (!updated.count) throw new PickupConflict("This pickup can no longer be rescheduled.");
      if (currentDate !== parsed.data.requestedDate || current.timeSlot !== parsed.data.timeSlot) {
        await moveSlot(transaction, currentDate, current.timeSlot, address.area, parsed.data.requestedDate, parsed.data.timeSlot, current.id);
      }
      const changed = await transaction.pickupRequest.findUniqueOrThrow({
        where: { id: current.id },
        include: publicPickupQuery()
      });
      await transaction.statusHistory.create({
        data: { pickupRequestId: current.id, status: current.status, actorId: request.user!.id, note: "Pickup rescheduled." }
      });
      await transaction.notification.create({
        data: { userId: request.user!.id, title: "Pickup rescheduled", message: `Your pickup is now scheduled for ${parsed.data.requestedDate}.` }
      });
      if (current.assignedCollectorId) {
        await transaction.notification.create({
          data: { userId: current.assignedCollectorId, title: "Pickup rescheduled", message: `A household rescheduled pickup ${current.id}.` }
        });
      }
      return changed;
    });
    response.json({ pickup });
  } catch (error) {
    if (error instanceof SlotFullConflict) {
      response.status(409).json({ error: "That time slot is full for this area. Choose another slot." });
      return;
    }
    if (error instanceof PickupConflict) {
      response.status(409).json({ error: error.message });
      return;
    }
    next(error);
  }
});

pickupRouter.patch("/:id/cancel", authenticate, async (request, response, next) => {
  if (request.user?.role !== "USER") {
    response.status(403).json({ error: "Only the household can cancel this pickup." });
    return;
  }
  try {
    const current = await prisma.pickupRequest.findFirst({
      where: { id: routeParam(request, "id"), householdId: request.user.id }
    });
    if (!current) {
      response.status(404).json({ error: "Pickup not found." });
      return;
    }
    if (!["REQUESTED", "ASSIGNED"].includes(current.status)) {
      response.status(409).json({ error: "A pickup cannot be cancelled after the collector is on the way." });
      return;
    }
    await prisma.$transaction(async (transaction) => {
      const updated = await transaction.pickupRequest.updateMany({
        where: { id: current.id, status: { in: ["REQUESTED", "ASSIGNED"] } },
        data: { status: "CANCELLED" }
      });
      if (!updated.count) throw new PickupConflict("This pickup can no longer be cancelled.");
      const address = await transaction.address.findUniqueOrThrow({ where: { id: current.addressId } });
      await releaseSlot(transaction, current.requestedDate.toISOString().slice(0, 10), current.timeSlot, address.area, current.id);
      await transaction.statusHistory.create({
        data: { pickupRequestId: current.id, status: "CANCELLED", actorId: request.user!.id }
      });
      await transaction.notification.create({
        data: { userId: request.user!.id, title: "Pickup cancelled", message: "Your pickup request has been cancelled." }
      });
      if (current.assignedCollectorId) {
        await transaction.notification.create({
          data: { userId: current.assignedCollectorId, title: "Pickup cancelled", message: `Pickup ${current.id} was cancelled by the household.` }
        });
      }
    });
    response.json({ message: "Pickup cancelled." });
  } catch (error) {
    if (error instanceof PickupConflict) {
      response.status(409).json({ error: error.message });
      return;
    }
    next(error);
  }
});

pickupRouter.patch("/:id/status", authenticate, async (request, response, next) => {
  const user = request.user!;
  if (user.role !== "MUNICIPAL") {
    response.status(403).json({ error: "Only the assigned collector can update pickup status." });
    return;
  }
  const parsed = z.object({
    status: z.enum(["ON_THE_WAY", "COLLECTED"]),
    note: z.string().trim().max(300).optional()
  }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Invalid pickup status." });
    return;
  }
  const previous = parsed.data.status === "ON_THE_WAY" ? "ASSIGNED" : "ON_THE_WAY";
  try {
    const pickup = await prisma.pickupRequest.findFirst({
      where: { id: routeParam(request, "id"), assignedCollectorId: user.id, status: previous },
      select: { id: true, householdId: true, recyclingCenterId: true }
    });
    if (!pickup) {
      response.status(409).json({ error: "This pickup is not assigned to you or the status transition is invalid." });
      return;
    }
    await prisma.$transaction(async (transaction) => {
      const changed = await transaction.pickupRequest.updateMany({
        where: { id: pickup.id, assignedCollectorId: user.id, status: previous },
        data: { status: parsed.data.status }
      });
      if (!changed.count) throw new PickupConflict("The pickup status changed. Refresh and try again.");
      await transaction.statusHistory.create({
        data: { pickupRequestId: pickup.id, status: parsed.data.status, actorId: user.id, note: parsed.data.note }
      });
      await transaction.notification.create({
        data: {
          userId: pickup.householdId,
          title: parsed.data.status === "ON_THE_WAY" ? "Collector on the way" : "Waste collected",
          message: parsed.data.status === "ON_THE_WAY" ? `${user.fullName} is on the way to your pickup.` : "Your waste has been collected and is awaiting center verification."
        }
      });
      if (parsed.data.status === "COLLECTED" && pickup.recyclingCenterId) {
        const center = await transaction.recyclingCenter.findUnique({
          where: { id: pickup.recyclingCenterId },
          select: { managerId: true, name: true }
        });
        if (center?.managerId) {
          await transaction.notification.create({
            data: { userId: center.managerId, title: "Pickup ready for verification", message: `A collected pickup for ${center.name} is ready for weight verification.` }
          });
        }
      }
    });
    response.json({ message: "Pickup status updated.", status: parsed.data.status });
  } catch (error) {
    if (error instanceof PickupConflict) {
      response.status(409).json({ error: error.message });
      return;
    }
    next(error);
  }
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) callback(null, true);
    else callback(new UnsupportedImage("Upload a JPG, PNG, or WebP image."));
  }
});

pickupRouter.post("/:id/photo", authenticate, (request, response, next) => {
  upload.single("photo")(request, response, (error) => {
    if (error instanceof multer.MulterError) {
      response.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: "Photo must be one image no larger than 5 MB." });
      return;
    }
    if (error instanceof UnsupportedImage) {
      response.status(400).json({ error: error.message });
      return;
    }
    if (error) {
      next(error);
      return;
    }
    void savePickupPhoto(request, response, next);
  });
});

async function savePickupPhoto(request: Request, response: Response, next: NextFunction) {
  try {
    if (request.user?.role !== "USER") {
      response.status(403).json({ error: "Only the household can add a pickup photo." });
      return;
    }
    if (!request.file) {
      response.status(400).json({ error: "Choose a JPG, PNG, or WebP photo." });
      return;
    }
    const file = request.file;
    const signature = file.buffer.subarray(0, 12);
    const type =
      signature.length >= 3 && signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff ? "jpg" :
      signature.length >= 8 &&
      signature[0] === 0x89 &&
      signature.toString("ascii", 1, 4) === "PNG" &&
      signature[4] === 0x0d &&
      signature[5] === 0x0a &&
      signature[6] === 0x1a &&
      signature[7] === 0x0a ? "png" :
      signature.length >= 12 &&
      signature.toString("ascii", 0, 4) === "RIFF" &&
      signature.toString("ascii", 8, 12) === "WEBP" ? "webp" : null;
    if (!type) {
      response.status(400).json({ error: "The uploaded file is not a supported image." });
      return;
    }
    const pickup = await prisma.pickupRequest.findFirst({
      where: { id: routeParam(request, "id"), householdId: request.user.id, status: { in: ["REQUESTED", "ASSIGNED"] } }
    });
    if (!pickup) {
      response.status(404).json({ error: "An editable pickup was not found." });
      return;
    }
    await mkdir(uploadDirectory, { recursive: true });
    const fileName = `${randomUUID()}.${type}`;
    await writeFile(path.join(uploadDirectory, fileName), file.buffer, { flag: "wx" });
    const updated = await prisma.pickupRequest.updateMany({
      where: { id: pickup.id, householdId: request.user.id, status: { in: ["REQUESTED", "ASSIGNED"] } },
      data: { photoPath: fileName }
    });
    if (!updated.count) {
      response.status(409).json({ error: "This pickup can no longer accept a photo." });
      return;
    }
    response.status(201).json({ message: "Photo uploaded." });
  } catch (error) {
    next(error);
  }
}

pickupRouter.post("/:id/complete", authenticate, (request, response, next) => {
  upload.single("photo")(request, response, (error) => {
    if (error instanceof multer.MulterError) {
      response.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: "Completion photo must be one image no larger than 5 MB." });
      return;
    }
    if (error instanceof UnsupportedImage) {
      response.status(400).json({ error: error.message });
      return;
    }
    if (error) {
      next(error);
      return;
    }
    void saveCompletionPhoto(request, response, next);
  });
});

async function saveCompletionPhoto(request: Request, response: Response, next: NextFunction) {
  try {
    if (request.user?.role !== "MUNICIPAL") {
      response.status(403).json({ error: "Only the assigned municipal collector can complete this task." });
      return;
    }
    if (!request.file) {
      response.status(400).json({ error: "Upload a cleaned-waste photo to complete this task." });
      return;
    }
    const file = request.file;
    const signature = file.buffer.subarray(0, 12);
    const type =
      signature.length >= 3 && signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff ? "jpg" :
      signature.length >= 8 &&
      signature[0] === 0x89 &&
      signature.toString("ascii", 1, 4) === "PNG" &&
      signature[4] === 0x0d &&
      signature[5] === 0x0a &&
      signature[6] === 0x1a &&
      signature[7] === 0x0a ? "png" :
      signature.length >= 12 &&
      signature.toString("ascii", 0, 4) === "RIFF" &&
      signature.toString("ascii", 8, 12) === "WEBP" ? "webp" : null;
    if (!type) {
      response.status(400).json({ error: "The uploaded completion photo is not supported." });
      return;
    }
    const pickup = await prisma.pickupRequest.findFirst({
      where: {
        id: routeParam(request, "id"),
        assignedCollectorId: request.user.id,
        status: { in: ["ON_THE_WAY", "COLLECTED"] }
      },
      select: { id: true, householdId: true }
    });
    if (!pickup) {
      response.status(404).json({ error: "An assigned active task was not found." });
      return;
    }
    await mkdir(uploadDirectory, { recursive: true });
    const fileName = `${randomUUID()}.${type}`;
    await writeFile(path.join(uploadDirectory, fileName), file.buffer, { flag: "wx" });
    await prisma.$transaction(async (transaction) => {
      const updated = await transaction.pickupRequest.updateMany({
        where: {
          id: pickup.id,
          assignedCollectorId: request.user!.id,
          status: { in: ["ON_THE_WAY", "COLLECTED"] }
        },
        data: { status: "COMPLETED", completionPhotoPath: fileName }
      });
      if (!updated.count) throw new PickupConflict("This task has already changed status.");
      await transaction.statusHistory.create({
        data: {
          pickupRequestId: pickup.id,
          status: "COMPLETED",
          actorId: request.user!.id,
          note: "Waste cleaning task completed with photo proof."
        }
      });
      await transaction.notification.create({
        data: {
          userId: pickup.householdId,
          title: "Waste task completed",
          message: "The municipal team marked your waste task complete and added photo proof."
        }
      });
    });
    response.status(200).json({ message: "Task completed and photo proof submitted to the admin." });
  } catch (error) {
    if (error instanceof PickupConflict) {
      response.status(409).json({ error: error.message });
      return;
    }
    next(error);
  }
}

export class PickupConflict extends Error {}

class SlotFullConflict extends Error {}

class UnsupportedImage extends Error {}

