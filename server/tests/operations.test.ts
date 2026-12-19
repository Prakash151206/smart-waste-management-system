import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/db";

describe("pickup, verification, and reward workflows", () => {
  const password = "StrongPass1!";
  const pickupDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  let householdId: string;
  let collectorId: string;
  let centerId: string;
  let categoryId: string;

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.notification.deleteMany();
    await prisma.statusHistory.deleteMany();
    await prisma.pointsTransaction.deleteMany();
    await prisma.redemption.deleteMany();
    await prisma.pickupSlotReservation.deleteMany();
    await prisma.pickupSlotCapacity.deleteMany();
    await prisma.pickupItem.deleteMany();
    await prisma.pickupRequest.deleteMany();
    await prisma.centerMaterial.deleteMany();
    await prisma.address.deleteMany();
    await prisma.wasteGuideItem.deleteMany();
    await prisma.reward.deleteMany();
    await prisma.recyclingCenter.deleteMany();
    await prisma.wasteCategory.deleteMany();
    await prisma.user.deleteMany();

    const passwordHash = await bcrypt.hash(password, 4);
    const household = await prisma.user.create({
      data: { fullName: "Household One", email: "household1@example.com", passwordHash, role: "HOUSEHOLD" }
    });
    const collector = await prisma.user.create({
      data: { fullName: "Collector One", email: "collector1@example.com", passwordHash, role: "COLLECTOR" }
    });
    const manager = await prisma.user.create({
      data: { fullName: "Center Manager", email: "center1@example.com", passwordHash, role: "CENTER" }
    });
    await prisma.user.create({
      data: { fullName: "Administrator", email: "admin1@example.com", passwordHash, role: "ADMIN" }
    });
    const category = await prisma.wasteCategory.create({
      data: { name: "Test Plastic", slug: "test-plastic", pointRate: 2 }
    });
    const center = await prisma.recyclingCenter.create({
      data: { name: "Test Recycling Center", managerId: manager.id }
    });
    await prisma.centerMaterial.create({
      data: { recyclingCenterId: center.id, wasteCategoryId: category.id }
    });
    householdId = household.id;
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

  function pickupBody(timeSlot = "08:00-10:00") {
    return {
      requestedDate: pickupDate,
      timeSlot,
      estimatedWeightKg: 4,
      address: {
        label: "Home",
        street: "1 Green Street",
        area: "Northside",
        city: "Greenville",
        postalCode: "12345",
        latitude: 10,
        longitude: 20
      },
      location: { latitude: 10, longitude: 20 },
      categoryIds: [categoryId]
    };
  }

  it("creates a household pickup, blocks past dates and full slots, and protects records by owner", async () => {
    const household = await signedIn("household1@example.com");
    const created = await household.post("/api/pickups").send(pickupBody());
    expect(created.status).toBe(201);
    expect(created.body.pickup.status).toBe("REQUESTED");
    expect(created.body.pickup.items).toHaveLength(1);
    const spoofedPhoto = await household
      .post(`/api/pickups/${created.body.pickup.id}/photo`)
      .attach("photo", Buffer.from("not an image"), { filename: "fake.png", contentType: "image/png" });
    expect(spoofedPhoto.status).toBe(400);

    const unauthorized = await request.agent(app)
      .post("/api/auth/login")
      .send({ email: "collector1@example.com", password });
    const otherAccount = request.agent(app);
    await otherAccount.post("/api/auth/login").send({ email: "collector1@example.com", password });
    const privatePickup = await otherAccount.get(`/api/pickups/${created.body.pickup.id}`);
    expect(unauthorized.status).toBe(200);
    expect(privatePickup.status).toBe(404);

    const past = await household.post("/api/pickups").send({
      ...pickupBody("10:00-12:00"),
      requestedDate: "2000-01-01"
    });
    expect(past.status).toBe(400);

    for (let index = 1; index < 8; index += 1) {
      const response = await household.post("/api/pickups").send(pickupBody());
      expect(response.status).toBe(201);
    }
    const fullSlot = await household.post("/api/pickups").send(pickupBody());
    expect(fullSlot.status).toBe(409);

    const availability = await household.get(`/api/pickups/availability?date=${pickupDate}&area=Northside`);
    expect(availability.body.slots.find((slot: { timeSlot: string }) => slot.timeSlot === "08:00-10:00").available).toBe(false);
    expect(await prisma.pickupRequest.count({ where: { householdId } })).toBe(8);

    expect((await household.patch(`/api/pickups/${created.body.pickup.id}/cancel`)).status).toBe(200);
    const reopened = await household.get(`/api/pickups/availability?date=${pickupDate}&area=Northside`);
    expect(reopened.body.slots.find((slot: { timeSlot: string }) => slot.timeSlot === "08:00-10:00").available).toBe(true);
  });

  it("keeps slot capacity atomic when requests arrive concurrently", async () => {
    const household = await signedIn("household1@example.com");
    const results = await Promise.all(Array.from({ length: 10 }, () =>
      household.post("/api/pickups").send(pickupBody("10:00-12:00"))
    ));
    expect(results.filter((result) => result.status === 201)).toHaveLength(8);
    expect(results.filter((result) => result.status === 409)).toHaveLength(2);
    expect(results.some((result) => result.status >= 500)).toBe(false);
    expect(await prisma.pickupRequest.count({ where: { householdId } })).toBe(8);
  });

  it("enforces role transitions, awards verification once, and redeems without a negative balance", async () => {
    const household = await signedIn("household1@example.com");
    const created = await household.post("/api/pickups").send(pickupBody());
    const pickupId = created.body.pickup.id as string;
    const pickupItemId = created.body.pickup.items[0].id as string;

    const deniedAssignment = await household.post(`/api/admin/pickups/${pickupId}/assign`).send({
      collectorId,
      recyclingCenterId: centerId
    });
    expect(deniedAssignment.status).toBe(403);

    const admin = await signedIn("admin1@example.com");
    expect((await admin.post(`/api/admin/pickups/${pickupId}/assign`).send({ collectorId, recyclingCenterId: centerId })).status).toBe(200);

    const collector = await signedIn("collector1@example.com");
    expect((await collector.patch(`/api/pickups/${pickupId}/status`).send({ status: "COLLECTED" })).status).toBe(409);
    expect((await collector.patch(`/api/pickups/${pickupId}/status`).send({ status: "ON_THE_WAY" })).status).toBe(200);
    expect((await collector.patch(`/api/pickups/${pickupId}/status`).send({ status: "COLLECTED" })).status).toBe(200);

    await prisma.reward.create({
      data: { name: "Test reward", description: "A test reward.", pointsCost: 5 }
    });
    const center = await signedIn("center1@example.com");
    const verification = await center.post(`/api/center/pickups/${pickupId}/verify`).send({
      items: [{ id: pickupItemId, verifiedWeightKg: 3.5 }]
    });
    expect(verification.status).toBe(200);
    expect(verification.body.pointsAwarded).toBe(7);
    expect((await center.post(`/api/center/pickups/${pickupId}/verify`).send({
      items: [{ id: pickupItemId, verifiedWeightKg: 3.5 }]
    })).status).toBe(404);

    let balance = await prisma.user.findUniqueOrThrow({ where: { id: householdId }, select: { pointsBalance: true } });
    expect(balance.pointsBalance).toBe(7);
    const catalog = await household.get("/api/rewards");
    const redemption = await household.post(`/api/rewards/${catalog.body.rewards[0].id}/redeem`);
    expect(redemption.status).toBe(201);
    balance = await prisma.user.findUniqueOrThrow({ where: { id: householdId }, select: { pointsBalance: true } });
    expect(balance.pointsBalance).toBe(2);
    expect((await household.get("/api/rewards/ledger")).body.transactions).toHaveLength(2);

    const insufficient = await household.post(`/api/rewards/${catalog.body.rewards[0].id}/redeem`);
    expect(insufficient.status).toBe(409);
    balance = await prisma.user.findUniqueOrThrow({ where: { id: householdId }, select: { pointsBalance: true } });
    expect(balance.pointsBalance).toBe(2);
  });

  it("allows administrators to deactivate accounts and blocks those accounts from signing in", async () => {
    const admin = await signedIn("admin1@example.com");
    const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: "admin1@example.com" } });
    const deactivated = await admin.patch(`/api/admin/users/${householdId}/active`).send({ isActive: false });
    expect(deactivated.status, JSON.stringify(deactivated.body)).toBe(200);
    expect((await request(app).post("/api/auth/login").send({
      email: "household1@example.com",
      password
    })).status).toBe(401);

    expect((await admin.patch(`/api/admin/users/${householdId}/active`).send({ isActive: true })).status).toBe(200);
    expect((await request(app).post("/api/auth/login").send({
      email: "household1@example.com",
      password
    })).status).toBe(200);
    expect((await admin.patch(`/api/admin/users/${adminUser.id}/active`).send({ isActive: false })).status).toBe(409);
  });

  it("supports guide search, profile leaderboard consent, and private notifications", async () => {
    const household = await signedIn("household1@example.com");
    const category = await prisma.wasteCategory.findUniqueOrThrow({ where: { id: categoryId } });
    await prisma.wasteGuideItem.create({
      data: {
        name: "Milk packet",
        categoryId: category.id,
        recyclable: true,
        preparation: "Rinse, dry, and flatten.",
        searchTerms: "milk pouch"
      }
    });
    const guide = await request(app).get("/api/guide?q=milk");
    expect(guide.status).toBe(200);
    expect(guide.body.items[0].name).toBe("Milk packet");

    const consent = await household.patch("/api/profile").send({ leaderboardOptIn: true });
    expect(consent.status).toBe(200);
    expect(consent.body.user.leaderboardOptIn).toBe(true);
    const leaderboard = await household.get("/api/rewards/leaderboard");
    expect(leaderboard.body.participants[0]).toMatchObject({ id: householdId, rank: 1 });

    await prisma.notification.create({
      data: { userId: householdId, title: "Test update", message: "Pickup update." }
    });
    expect((await household.get("/api/notifications")).body.notifications).toHaveLength(1);
    const otherHousehold = await prisma.user.create({
      data: { fullName: "Other Household", email: "other@example.com", passwordHash: await bcrypt.hash(password, 4), role: "HOUSEHOLD" }
    });
    const other = await signedIn(otherHousehold.email);
    expect((await other.get("/api/notifications")).body.notifications).toHaveLength(0);
  });

  it("filters admin category reports and exports a CSV", async () => {
    const address = await prisma.address.create({
      data: { label: "Home", street: "1 Green Street", area: "Northside", city: "Greenville", postalCode: "12345", userId: householdId }
    });
    const pickup = await prisma.pickupRequest.create({
      data: {
        requestedDate: new Date(`${pickupDate}T00:00:00.000Z`),
        timeSlot: "08:00-10:00",
        estimatedWeightKg: 4,
        status: "VERIFIED",
        householdId,
        addressId: address.id,
        items: { create: { wasteCategoryId: categoryId, verifiedWeightKg: 2.75 } },
        history: { create: { status: "VERIFIED" } }
      }
    });
    const admin = await signedIn("admin1@example.com");
    const query = `from=${pickupDate}&to=${pickupDate}&area=Northside`;
    const report = await admin.get(`/api/admin/reports?${query}`);
    expect(report.status).toBe(200);
    expect(report.body).toMatchObject({ totalPickups: 1, totalKg: 2.75, activeHouseholds: 1 });
    const csv = await admin.get(`/api/admin/reports.csv?${query}`);
    expect(csv.status).toBe(200);
    expect(csv.text).toContain("Test Plastic");
    expect(pickup.id).toBeTruthy();
  });
});
