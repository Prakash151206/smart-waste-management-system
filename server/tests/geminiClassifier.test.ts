import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/db";

describe("Gemini photo classifier add-on", () => {
  const password = "StrongPass1!";
  const validPngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let householdId: string;
  let email: string;

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    const passwordHash = await bcrypt.hash(password, 4);
    email = `gemini-${randomUUID()}@example.com`;
    const household = await prisma.user.create({
      data: { fullName: "Gemini Test Household", email, passwordHash, role: "HOUSEHOLD" }
    });
    householdId = household.id;
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await prisma.user.delete({ where: { id: householdId } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function signedIn() {
    const agent = request.agent(app);
    const response = await agent.post("/api/auth/login").send({ email, password });
    expect(response.status).toBe(200);
    return agent;
  }

  it("requires authentication and rejects unsupported image types", async () => {
    const anonymous = await request(app)
      .post("/api/addons/gemini-classifier/classify")
      .attach("photo", Buffer.from("not an image"), { filename: "file.gif", contentType: "image/gif" });
    const household = await signedIn();
    const unsupported = await household
      .post("/api/addons/gemini-classifier/classify")
      .attach("photo", Buffer.from("not an image"), { filename: "file.gif", contentType: "image/gif" });

    expect(anonymous.status).toBe(401);
    expect(unsupported.status).toBe(400);
  });

  it("validates image signatures and reports missing Gemini configuration", async () => {
    const household = await signedIn();
    const invalidImage = await household
      .post("/api/addons/gemini-classifier/classify")
      .attach("photo", Buffer.from("not a PNG"), { filename: "fake.png", contentType: "image/png" });
    vi.stubEnv("GEMINI_API_KEY", "");
    const missingKey = await household
      .post("/api/addons/gemini-classifier/classify")
      .attach("photo", validPngHeader, { filename: "sample.png", contentType: "image/png" });

    expect(invalidImage.status).toBe(400);
    expect(missingKey.status).toBe(503);
    expect(missingKey.body.error).toContain("GEMINI_API_KEY");
  });
});
