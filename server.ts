import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const VALID_VOICES = new Set(["Puck", "Charon", "Kore", "Fenrir", "Zephyr"]);
const DEFAULT_MODEL = "gemini-3.8-flash-lite-tts";
const EXPRESSIVE_MODEL = "gemini-3.8-flash-tts";
const VALID_MODELS = new Set([DEFAULT_MODEL, EXPRESSIVE_MODEL]);

// Dedicated module-scope TTS client using v1beta for speechMetadata and speechConfig
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

interface TtsRequestBody {
  text?: string;
  voiceName?: string;
  style?: string;
  model?: string;
}

interface ParsedErrorInfo {
  status: number;
  message: string;
  isQuotaExhausted: boolean;
  isDailyLimit: boolean;
  isTransient: boolean;
  retryAfterSec: number;
}

function parseRetryDelaySec(raw: string, parsedDetails?: unknown[]): number {
  if (Array.isArray(parsedDetails)) {
    for (const d of parsedDetails) {
      if (
        d &&
        typeof d === "object" &&
        "retryDelay" in d &&
        typeof (d as { retryDelay?: unknown }).retryDelay === "string"
      ) {
        const secs = parseFloat((d as { retryDelay: string }).retryDelay);
        if (!Number.isNaN(secs) && secs > 0) return Math.ceil(secs);
      }
    }
  }
  const match = raw.match(/retry in\s+([0-9]+(?:\.[0-9]+)?)\s*s/i);
  if (match) {
    return Math.ceil(parseFloat(match[1]));
  }
  return 0;
}

function extractCleanErrorMessage(err: unknown): ParsedErrorInfo {
  const raw = err instanceof Error ? err.message : String(err);

  let parsedMessage = raw;
  let parsedStatus = 500;
  let parsedDetails: unknown[] | undefined;

  const jsonStart = raw.indexOf("{");
  if (jsonStart !== -1) {
    try {
      const outer = JSON.parse(raw.slice(jsonStart)) as {
        error?: {
          code?: number;
          message?: string;
          status?: string;
          details?: unknown[];
        };
      };
      if (outer?.error?.message) {
        parsedMessage = outer.error.message;
      }
      if (typeof outer?.error?.code === "number") {
        parsedStatus = outer.error.code;
      }
      if (Array.isArray(outer?.error?.details)) {
        parsedDetails = outer.error.details;
      }
    } catch {
      // keep raw message
    }
  }

  const isQuotaExhausted =
    parsedStatus === 429 ||
    raw.includes("RESOURCE_EXHAUSTED") ||
    raw.includes("Quota exceeded");

  const retryAfterSec = parseRetryDelaySec(raw, parsedDetails);

  // Distinguish PerDay quota vs PerMinute rate limits accurately
  const isDailyLimit =
    raw.includes("PerDay") ||
    raw.includes("per day") ||
    retryAfterSec > 120;

  const isTransient =
    !isDailyLimit &&
    (parsedStatus === 503 ||
      raw.includes("UNAVAILABLE") ||
      raw.includes("ECONNRESET") ||
      isQuotaExhausted);

  if (raw.includes("PERMISSION_DENIED") || parsedStatus === 403) {
    return {
      status: 403,
      message:
        "Izin API ditolak (403). Periksa kunci API Anda di panel Settings > Secrets.",
      isQuotaExhausted: false,
      isDailyLimit: false,
      isTransient: false,
      retryAfterSec: 0,
    };
  }

  if (raw.includes("API_KEY_INVALID") || parsedStatus === 400) {
    return {
      status: 400,
      message: parsedMessage.includes("API key")
        ? "Kunci API tidak valid. Periksa kunci API Anda di panel Settings > Secrets."
        : parsedMessage,
      isQuotaExhausted: false,
      isDailyLimit: false,
      isTransient: false,
      retryAfterSec: 0,
    };
  }

  if (isQuotaExhausted) {
    const waitHint = retryAfterSec > 0 ? retryAfterSec : 10;
    return {
      status: 429,
      message: isDailyLimit
        ? "Batas kuota harian gratis untuk model ini tercapai. Gunakan model Flash Lite TTS atau pilih kunci API berbayar di Settings > Secrets."
        : `Batas kecepatan permintaan API tercapai. Menunggu ${waitHint} detik sebelum mencoba ulang.`,
      isQuotaExhausted: true,
      isDailyLimit,
      isTransient,
      retryAfterSec: isDailyLimit ? retryAfterSec : waitHint,
    };
  }

  return {
    status: parsedStatus >= 400 && parsedStatus < 600 ? parsedStatus : 500,
    message: parsedMessage,
    isQuotaExhausted: false,
    isDailyLimit: false,
    isTransient: false,
    retryAfterSec: 0,
  };
}

async function generateTtsAudio(
  model: string,
  text: string,
  voiceName: string,
  style: string
) {
  const part: {
    text: string;
    speechMetadata?: { style: string };
  } = { text };

  if (style) {
    part.speechMetadata = { style };
  }

  const response = await ttsAi.models.generateContent({
    model,
    contents: [
      {
        role: "user",
        parts: [part],
      },
    ],
    config: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const audioPart = parts.find((p) => p.inlineData?.data);
  const base64Audio = audioPart?.inlineData?.data;
  const mimeType = audioPart?.inlineData?.mimeType || "audio/wav";

  if (!base64Audio) {
    throw new Error(
      "Model tidak mengembalikan data audio. Coba ubah teks atau gaya narasi."
    );
  }

  return { base64Audio, mimeType };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post("/api/tts", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error:
          "GEMINI_API_KEY belum dikonfigurasi di server. Silakan periksa panel Settings > Secrets.",
      });
      return;
    }

    const body = (req.body || {}) as TtsRequestBody;
    const text = typeof body.text === "string" ? body.text.trim() : "";
    const voiceName =
      typeof body.voiceName === "string" && VALID_VOICES.has(body.voiceName)
        ? body.voiceName
        : "Charon";
    const requestedModel =
      typeof body.model === "string" && VALID_MODELS.has(body.model)
        ? body.model
        : DEFAULT_MODEL;
    const style = typeof body.style === "string" ? body.style.trim() : "";

    if (!text) {
      res.status(400).json({ error: "Teks segmen tidak boleh kosong." });
      return;
    }

    if (text.length > 5000) {
      res
        .status(400)
        .json({ error: "Teks segmen melebihi batas maksimal 5000 karakter." });
      return;
    }

    let activeModel = requestedModel;
    let fallbackModelUsed: string | undefined;

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const result = await generateTtsAudio(
          activeModel,
          text,
          voiceName,
          style
        );
        res.json({
          audioBase64: result.base64Audio,
          mimeType: result.mimeType,
          model: activeModel,
          fallbackModelUsed,
          voiceName,
        });
        return;
      } catch (err) {
        const info = extractCleanErrorMessage(err);

        // Automatic fallback from expressive Flash TTS to Flash Lite TTS on quota exhaustion
        if (
          info.isQuotaExhausted &&
          activeModel === EXPRESSIVE_MODEL &&
          !fallbackModelUsed
        ) {
          activeModel = DEFAULT_MODEL;
          fallbackModelUsed = DEFAULT_MODEL;
          continue;
        }

        // Wait briefly on server only for short transient delays (<= 6s)
        if (attempt < 2 && info.isTransient && info.retryAfterSec <= 6) {
          const waitMs = Math.max(1500, info.retryAfterSec * 1000);
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }

        console.error(
          `TTS error (${activeModel}, retryAfter=${info.retryAfterSec}s, daily=${info.isDailyLimit}):`,
          info.message
        );
        res.status(info.status).json({
          error: info.message,
          retryAfterSec: info.retryAfterSec,
          isDailyLimit: info.isDailyLimit,
        });
        return;
      }
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`NaskahSuara server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
