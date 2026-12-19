import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/db";

describe("authentication API", () => {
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
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("registers household accounts only and returns an HttpOnly session cookie", async () => {
    const response = await request(app).post("/api/auth/register").send({
      fullName: "Asha Household",
      email: "ASHA@example.com",
      password: "StrongPass1!"
    });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      fullName: "Asha Household",
      email: "asha@example.com",
      role: "HOUSEHOLD"
    });
    expect(response.body.user.passwordHash).toBeUndefined();
    expect(response.headers["set-cookie"][0]).toContain("HttpOnly");
  });

  it("keeps public registration at household role when a privileged role is supplied", async () => {
    const response = await request(app).post("/api/auth/register").send({
      fullName: "Unauthorized Admin",
      email: "attacker@example.com",
      password: "StrongPass1!",
      role: "ADMIN"
    });

    expect(response.status).toBe(201);
    expect(response.body.user.role).toBe("HOUSEHOLD");
    expect(await prisma.user.count()).toBe(1);
  });

  it("requires authentication and restricts account creation to administrators", async () => {
    const passwordHash = await bcrypt.hash("StrongPass1!", 4);
    await prisma.user.create({
      data: {
        fullName: "Demo Collector",
        email: "collector@example.com",
        passwordHash,
        role: "COLLECTOR"
      }
    });
    const collectorLogin = await request(app).post("/api/auth/login").send({
      email: "collector@example.com",
      password: "StrongPass1!"
    });
    const denied = await request(app)
      .post("/api/users")
      .set("Cookie", collectorLogin.headers["set-cookie"])
      .send({
        fullName: "New Collector",
        email: "new@example.com",
        password: "StrongPass1!",
        role: "COLLECTOR"
      });
    const anonymous = await request(app).get("/api/auth/me");

    expect(denied.status).toBe(403);
    expect(anonymous.status).toBe(401);
  });

  it("allows administrators to create a center account and its center record", async () => {
    const passwordHash = await bcrypt.hash("StrongPass1!", 4);
    const admin = await prisma.user.create({
      data: { fullName: "Municipal Admin", email: "admin@example.com", passwordHash, role: "ADMIN" }
    });
    const signedIn = await request(app).post("/api/auth/login").send({
      email: admin.email,
      password: "StrongPass1!"
    });
    const created = await request(app)
      .post("/api/users")
      .set("Cookie", signedIn.headers["set-cookie"])
      .send({
        fullName: "Center Manager",
        email: "manager@example.com",
        password: "StrongPass1!",
        role: "CENTER",
        centerName: "North Recycling Center"
      });

    expect(created.status).toBe(201);
    expect(created.body.user.role).toBe("CENTER");
    expect(await prisma.recyclingCenter.count()).toBe(1);
  });
});
