import "./config";
import bcrypt from "bcryptjs";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { authenticate, requireRole, setSessionCookie, sessionCookieName } from "./auth";
import { config } from "./config";
import { prisma } from "./db";
import type { AuthenticatedUser, UserRole } from "./types";
import { accountRouter } from "./routes/account";
import { adminRouter } from "./routes/admin";
import { guideRouter } from "./routes/guide";
import { pickupRouter } from "./routes/pickups";
import { rewardsRouter } from "./routes/rewards";
import { workflowRouter } from "./routes/workflows";
import { feedbackAddonRouter } from "./addons/feedback/router";
import { geminiClassifierAddonRouter } from "./addons/gemini-classifier/router";
import { municipalRequestsAddonRouter } from "./addons/municipal-requests/router";

const app = express();
const passwordSchema = z.string().min(8).max(72);
const emailSchema = z.string().trim().email().max(254).transform((email) => email.toLowerCase());
const publicUserSelect = {
  id: true,
  fullName: true,
  email: true,
  role: true,
  createdAt: true
} satisfies Prisma.UserSelect;

app.disable("x-powered-by");
app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true }));
app.use(express.json({ limit: "32kb" }));
app.use(cookieParser());

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.NODE_ENV === "test" ? 1000 : 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts. Please try again later." }
});

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.use("/api/guide", guideRouter);
app.use("/api/pickups", pickupRouter);
app.use("/api", workflowRouter);
app.use("/api/rewards", rewardsRouter);
app.use("/api/admin", adminRouter);
app.use("/api", accountRouter);
app.use("/api/addons/feedback", feedbackAddonRouter);
app.use("/api/addons/gemini-classifier", geminiClassifierAddonRouter);
app.use("/api/addons/municipal-requests", municipalRequestsAddonRouter);

app.post(
  "/api/auth/register",
  async (request, response, next) => {
    const inputSchema = z.object({
      fullName: z.string().trim().min(2).max(100),
      email: emailSchema,
      password: passwordSchema
    });
    const parsed = inputSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid registration details.", details: parsed.error.flatten() });
      return;
    }

    try {
      const passwordHash = await bcrypt.hash(parsed.data.password, 12);
      const user = await prisma.user.create({
        data: {
          fullName: parsed.data.fullName,
          email: parsed.data.email,
          passwordHash,
          role: "HOUSEHOLD"
        },
        select: publicUserSelect
      });
      setSessionCookie(response, user);
      response.status(201).json({ user });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        response.status(409).json({ error: "An account with this email already exists." });
        return;
      }
      next(error);
    }
  }
);

app.post("/api/auth/login", loginLimiter, async (request, response, next) => {
  const inputSchema = z.object({ email: emailSchema, password: passwordSchema });
  const parsed = inputSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter a valid email and password." });
    return;
  }

  try {
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    const passwordMatches = user ? await bcrypt.compare(parsed.data.password, user.passwordHash) : false;
    if (!user || !passwordMatches || !user.isActive) {
      response.status(401).json({ error: "Email or password is incorrect." });
      return;
    }
    if (!isUserRole(user.role)) {
      response.status(403).json({ error: "This account has an unsupported role." });
      return;
    }

    const publicUser: AuthenticatedUser = {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt
    };
    setSessionCookie(response, publicUser);
    response.json({ user: publicUser });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/logout", (_request, response) => {
  response.clearCookie(sessionCookieName, {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/"
  });
  response.status(204).end();
});

app.get("/api/auth/me", authenticate, (request, response) => {
  response.json({ user: request.user });
});

app.post("/api/users", authenticate, requireRole("ADMIN"), async (request, response, next) => {
  const inputSchema = z.discriminatedUnion("role", [
    z.object({
      fullName: z.string().trim().min(2).max(100),
      email: emailSchema,
      password: passwordSchema,
      role: z.literal("COLLECTOR")
    }),
    z.object({
      fullName: z.string().trim().min(2).max(100),
      email: emailSchema,
      password: passwordSchema,
      role: z.literal("ADMIN")
    }),
    z.object({
      fullName: z.string().trim().min(2).max(100),
      email: emailSchema,
      password: passwordSchema,
      role: z.literal("CENTER"),
      centerName: z.string().trim().min(2).max(120)
    })
  ]);
  const parsed = inputSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Invalid account details.", details: parsed.error.flatten() });
    return;
  }

  try {
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await prisma.user.create({
      data: {
        fullName: parsed.data.fullName,
        email: parsed.data.email,
        passwordHash,
        role: parsed.data.role,
        ...(parsed.data.role === "CENTER"
          ? { managedCenter: { create: { name: parsed.data.centerName } } }
          : {})
      },
      select: publicUserSelect
    });
    response.status(201).json({ user });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      response.status(409).json({ error: "An account with this email already exists." });
      return;
    }
    next(error);
  }
});

app.use("/api", (_request, response) => {
  response.status(404).json({ error: "API endpoint not found." });
});

const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof SyntaxError && "body" in error) {
    response.status(400).json({ error: "Request body must contain valid JSON." });
    return;
  }
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: unknown }).status;
    if (status === 413) {
      response.status(413).json({ error: "Request payload is too large." });
      return;
    }
  }
  console.error("Unhandled API error.", error);
  response.status(500).json({ error: "An unexpected server error occurred." });
};

app.use(errorHandler);

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function isUserRole(role: string): role is UserRole {
  return role === "HOUSEHOLD" || role === "COLLECTOR" || role === "CENTER" || role === "ADMIN";
}

export { app };
