import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/db";

describe("municipal pickup decisions", () => {
  const password = "StrongPass1!";
  const pickupDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  let householdId: string;
  let adminId: string;
  let collectorId: string;
  let centerId: string;
  let categoryId: string;

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.notification.deleteMany();
    await prisma.municipalAcceptance.deleteMany();
    await prisma.pickupFeedback.deleteMany();
    await prisma.pointsTransaction.deleteMany();
    await prisma.redemption.deleteMany();
    await prisma.statusHistory.deleteMany();
    await prisma.pickupSlotReservation.deleteMany();
    await prisma.pickupSlotCapacity.deleteMany();
    await prisma.pickupItem.deleteMany();
    await prisma.pickupRequest.deleteMany();
    await prisma.address.deleteMany();
    await prisma.wasteGuideItem.deleteMany();
    await prisma.centerMaterial.deleteMany();
    await prisma.recyclingCenter.deleteMany();
    await prisma.reward.deleteMany();
    await prisma.wasteCategory.deleteMany();
    await prisma.user.deleteMany();

    const passwordHash = await bcrypt.hash(password, 4);
    const [household, admin, collector, manager, category] = await Promise.all([
      prisma.user.create({ data: { fullName: "User One", email: "decision-household@example.com", passwordHash, role: "USER" } }),
      prisma.user.create({ data: { fullName: "Municipal Admin", email: "decision-admin@example.com", passwordHash, role: "ADMIN" } }),
      prisma.user.create({ data: { fullName: "Municipal Officer", email: "decision-municipal@example.com", passwordHash, role: "MUNICIPAL" } }),
      prisma.user.create({ data: { fullName: "Center Manager", email: "decision-center@example.com", passwordHash, role: "MUNICIPAL" } }),
      prisma.wasteCategory.create({ data: { name: "Decision Plastic", slug: "decision-plastic" } })
    ]);
    const center = await prisma.recyclingCenter.create({ data: { name: "Decision Center", managerId: manager.id } });
    householdId = household.id;
    adminId = admin.id;
    collectorId = collector.id;
    centerId = center.id;
    categoryId = category.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function signedIn(email: string) {
    const agent = request.agent(app);
    const response = await agent.post("/api/auth/login").send({ email, password });
    expect(response.status).toBe(200);
    return agent;
  }

  it("requires municipal acceptance before assignment and keeps requests acceptance-only", async () => {
    const household = await signedIn("decision-household@example.com");
    const created = await household.post("/api/pickups").send({
      requestedDate: pickupDate,
      timeSlot: "08:00-10:00",
      estimatedWeightKg: 4,
      address: {
        label: "Home",
        street: "1 Green Street",
        area: "Northside",
        city: "Greenville",
        postalCode: "12345"
      },
      location: { latitude: 10, longitude: 20 },
      categoryIds: [categoryId]
    });
    expect(created.status).toBe(201);
    const pickupId = created.body.pickup.id as string;

    expect((await household.get("/api/addons/municipal-requests/requests")).status).toBe(403);
    expect((await household.post(`/api/addons/municipal-requests/pickups/${pickupId}/accept`).send({})).status).toBe(403);
    const admin = await signedIn("decision-admin@example.com");
    const queue = await admin.get("/api/addons/municipal-requests/requests");
    expect(queue.status).toBe(200);
    expect(queue.body.pickups).toHaveLength(1);
    expect(queue.body.pickups[0].municipalAcceptance).toBeNull();

    const accepted = await admin.post(`/api/addons/municipal-requests/pickups/${pickupId}/accept`).send({});
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    expect((await admin.post(`/api/addons/municipal-requests/pickups/${pickupId}/accept`).send({})).status).toBe(409);
    expect((await admin.post(`/api/addons/municipal-requests/pickups/${pickupId}/decline`).send({})).status).toBe(409);
    expect((await prisma.pickupRequest.findUniqueOrThrow({ where: { id: pickupId } })).status).toBe("REQUESTED");
    const acceptance = await prisma.municipalAcceptance.findUniqueOrThrow({ where: { pickupRequestId: pickupId } });
    expect(acceptance.adminId).toBe(adminId);
    const history = await prisma.statusHistory.findFirstOrThrow({
      where: { pickupRequestId: pickupId, note: { contains: "Municipality accepted" } }
    });
    expect(history.actorId).toBe(adminId);
    const notification = await prisma.notification.findFirstOrThrow({ where: { userId: householdId, title: "Pickup request accepted" } });
    expect(notification.message).toContain("approved");

    const acceptedQueue = await admin.get("/api/addons/municipal-requests/requests");
    expect(acceptedQueue.body.pickups[0].municipalAcceptance.id).toBe(acceptance.id);
    const assigned = await admin.post(`/api/admin/pickups/${pickupId}/assign`).send({
      collectorId,
      recyclingCenterId: centerId
    });
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(200);
    expect((await prisma.pickupRequest.findUniqueOrThrow({ where: { id: pickupId } })).status).toBe("ASSIGNED");
    expect((await admin.get("/api/addons/municipal-requests/requests")).body.pickups).toHaveLength(0);
  });

  it("lets an assigned collector submit photo proof and complete a task", async () => {
    const household = await signedIn("decision-household@example.com");
    const created = await household.post("/api/pickups").send({
      requestedDate: pickupDate,
      timeSlot: "08:00-10:00",
      estimatedWeightKg: 3,
      address: {
        label: "Home",
        street: "2 Clean Street",
        area: "Southside",
        city: "Greenville",
        postalCode: "12345"
      },
      location: { latitude: 11, longitude: 21 },
      categoryIds: [categoryId]
    });
    const pickupId = created.body.pickup.id as string;
    const admin = await signedIn("decision-admin@example.com");
    await admin.post(`/api/addons/municipal-requests/pickups/${pickupId}/accept`).send({});
    await admin.post(`/api/admin/pickups/${pickupId}/assign`).send({
      collectorId,
      recyclingCenterId: centerId
    });

    const collector = await signedIn("decision-municipal@example.com");
    const routed = await collector.patch(`/api/pickups/${pickupId}/status`).send({ status: "ON_THE_WAY" });
    expect(routed.status).toBe(200);

    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAF/gJ/n8ZlWQAAAABJRU5ErkJggg==", "base64");
    const completed = await collector
      .post(`/api/pickups/${pickupId}/complete`)
      .attach("photo", png, { filename: "completion.png", contentType: "image/png" });
    expect(completed.status, JSON.stringify(completed.body)).toBe(200);

    const pickup = await prisma.pickupRequest.findUniqueOrThrow({ where: { id: pickupId } });
    expect(pickup.status).toBe("COMPLETED");
    expect(pickup.completionPhotoPath).toBeTruthy();
    const photo = await admin.get(`/api/pickups/${pickupId}/completion-photo`);
    expect(photo.status).toBe(200);
  });
});
