import dotenv from "dotenv";
import { resolve } from "node:path";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { authenticate, requireRole } from "../../auth";
import { classifyWasteImage, GeminiConfigurationError, GeminiProviderError } from "./service";

dotenv.config({ path: resolve(process.cwd(), ".env") });

export const geminiClassifierAddonRouter = Router();

class UnsupportedImage extends Error {}

const classifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many photo classifications. Try again later." }
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) callback(null, true);
    else callback(new UnsupportedImage("Upload a JPG, PNG, or WebP image."));
  }
});

geminiClassifierAddonRouter.post(
  "/classify",
  authenticate,
  requireRole("HOUSEHOLD"),
  classifyLimiter,
  (request, response, next) => {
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
      void classifyPhoto(request, response, next);
    });
  }
);

async function classifyPhoto(
  request: Parameters<Parameters<typeof geminiClassifierAddonRouter.post>[1]>[0],
  response: Parameters<Parameters<typeof geminiClassifierAddonRouter.post>[1]>[1],
  next: Parameters<Parameters<typeof geminiClassifierAddonRouter.post>[1]>[2]
) {
  const file = request.file;
  if (!file) {
    response.status(400).json({ error: "Choose a JPG, PNG, or WebP photo." });
    return;
  }

  const mimeType = detectImageMime(file.buffer);
  if (!mimeType || mimeType !== file.mimetype) {
    response.status(400).json({ error: "The uploaded file is not a valid JPG, PNG, or WebP image." });
    return;
  }

  try {
    const classification = await classifyWasteImage(file.buffer, mimeType);
    response.json({ classification });
  } catch (error) {
    if (error instanceof GeminiConfigurationError) {
      response.status(503).json({ error: error.message });
      return;
    }
    if (error instanceof GeminiProviderError) {
      console.error("Gemini photo classification failed.");
      response.status(502).json({ error: "Gemini could not classify this photo. Try again with a clearer image." });
      return;
    }
    next(error);
  }
}

function detectImageMime(buffer: Buffer): string | null {
  const signature = buffer.subarray(0, 12);
  if (signature.length >= 3 && signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    signature.length >= 8 &&
    signature[0] === 0x89 &&
    signature.toString("ascii", 1, 4) === "PNG" &&
    signature[4] === 0x0d &&
    signature[5] === 0x0a &&
    signature[6] === 0x1a &&
    signature[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    signature.length >= 12 &&
    signature.toString("ascii", 0, 4) === "RIFF" &&
    signature.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}
