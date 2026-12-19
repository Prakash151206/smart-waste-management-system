import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/db";

describe("pickup feedback add-on", () => {
  const password = "StrongPass1!";
  let householdId: string;
  let pickupId: string;
  let unverifiedPickupId: string;
  let otherPickupId: string;

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.pickupFeedback.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.statusHistory.deleteMany();
    await prisma.pointsTransaction.deleteMany();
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
      data: { fullName: "Feedback Household", email: "feedback@example.com", passwordHash, role: "HOUSEHOLD" }
    });
    const otherHousehold = await prisma.user.create({
      data: { fullName: "Other Household", email: "other-feedback@example.com", passwordHash, role: "HOUSEHOLD" }
    });
    const address = await prisma.address.create({
      data: { userId: household.id, label: "Home", street: "1 Green Street", area: "Northside", city: "Greenville", postalCode: "12345" }
    });
    const otherAddress = await prisma.address.create({
      data: { userId: otherHousehold.id, label: "Home", street: "2 Green Street", area: "Northside", city: "Greenville", postalCode: "12345" }
    });
    const verifiedPickup = await prisma.pickupRequest.create({
      data: {
        householdId: household.id,
        addressId: address.id,
        status: "VERIFIED",
        requestedDate: new Date(Date.now() + 86400000),
        timeSlot: "08:00-10:00",
        estimatedWeightKg: 2
      }
    });
    const unverifiedPickup = await prisma.pickupRequest.create({
      data: {
        householdId: household.id,
        addressId: address.id,
        status: "COLLECTED",
        requestedDate: new Date(Date.now() + 86400000),
        timeSlot: "10:00-12:00",
        estimatedWeightKg: 2
      }
    });
    const otherPickup = await prisma.pickupRequest.create({
      data: {
        householdId: otherHousehold.id,
        addressId: otherAddress.id,
        status: "VERIFIED",
        requestedDate: new Date(Date.now() + 86400000),
        timeSlot: "12:00-14:00",
        estimatedWeightKg: 2
      }
    });
    householdId = household.id;
    pickupId = verifiedPickup.id;
    unverifiedPickupId = unverifiedPickup.id;
    otherPickupId = otherPickup.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function signedIn() {
    const agent = request.agent(app);
    const response = await agent.post("/api/auth/login").send({ email: "feedback@example.com", password });
    expect(response.status).toBe(200);
    return agent;
  }

  it("allows the owner to submit one rating for a verified pickup", async () => {
    const household = await signedIn();
    const created = await household.post(`/api/addons/feedback/${pickupId}`).send({ rating: 5, comment: "Friendly and on time." });
    expect(created.status).toBe(201);
    expect(created.body.feedback).toMatchObject({ rating: 5, comment: "Friendly and on time." });

    const duplicate = await household.post(`/api/addons/feedback/${pickupId}`).send({ rating: 4 });
    const saved = await household.get(`/api/addons/feedback/${pickupId}`);
    expect(duplicate.status).toBe(409);
    expect(saved.body.feedback.id).toBe(created.body.feedback.id);
  });

  it("rejects invalid ratings, unverified pickups, and another household's pickup", async () => {
    const household = await signedIn();
    const invalid = await household.post(`/api/addons/feedback/${pickupId}`).send({ rating: 6 });
    const unverified = await household.post(`/api/addons/feedback/${unverifiedPickupId}`).send({ rating: 3 });
    const privatePickup = await household.get(`/api/addons/feedback/${otherPickupId}`);

    expect(invalid.status).toBe(400);
    expect(unverified.status).toBe(404);
    expect(privatePickup.status).toBe(404);
    expect(await prisma.pickupFeedback.count({ where: { householdId } })).toBe(0);
  });
});
