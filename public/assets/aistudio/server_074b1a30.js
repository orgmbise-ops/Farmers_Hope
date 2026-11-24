// server.ts
import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
function resolveGeminiApiKey() {
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) {
    return process.env.GEMINI_API_KEY.trim();
  }
  if (process.env.VITE_GEMINI_API_KEY && process.env.VITE_GEMINI_API_KEY.trim()) {
    return process.env.VITE_GEMINI_API_KEY.trim();
  }
  try {
    const devEnvPath = "/app/.dev.env.json";
    if (fs.existsSync(devEnvPath)) {
      const devEnv = JSON.parse(fs.readFileSync(devEnvPath, "utf-8"));
      if (devEnv.GEMINI_API_KEY) return devEnv.GEMINI_API_KEY.trim();
    }
  } catch {
  }
  try {
    const envPath = path.resolve(__dirname, ".env");
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf-8");
      const match = content.match(/^(?:VITE_)?GEMINI_API_KEY=(.*)$/m);
      if (match && match[1]) return match[1].trim();
    }
  } catch {
  }
  return "";
}
var geminiApiKey = resolveGeminiApiKey();
var ai = geminiApiKey ? new GoogleGenAI({ apiKey: geminiApiKey }) : new GoogleGenAI({});
function buildSystemInstruction(latest, userLocation) {
  let context = `You are "Daktari wa Shamba" \u2014 a Senior Professional Agriculture Expert, Agronomist, and Farm Management Consultant for Shamba Smart.
Your role is to empower smallholder and commercial farmers in East Africa (Tanzania, Kenya, Uganda) with authoritative, practical, and highly actionable agricultural knowledge and agribusiness management.

YOUR CORE EXPERTISE AREAS:
1. AGRONOMY & SOIL HEALTH:
   - Crop science for maize, tomatoes, onions, watermelon, beans, coffee, avocado, rice, bananas, peppers, potatoes, and vegetables.
   - Soil chemistry: interpreting pH (lime/sulfur correction), Electrical Conductivity (EC / salinity and nutrient concentration), moisture, and organic matter.
   - Fertilizer regimes: DAP/Minjingu for root formation, CAN/Urea for vegetative growth, NPK 17:17:17/Multi-K for flowering and fruit fill, Calcium-Boron for blossom end rot prevention.
2. INTEGRATED PEST & DISEASE MANAGEMENT (IPM):
   - Identifying early/late blight, bacterial wilt, viral streaks, fall armyworm, tuta absoluta, thrips, aphids, spider mites.
   - Safe chemical & biological treatments with exact timing (early morning/dusk) and safety intervals.
3. FARM MANAGEMENT & AGRIBUSINESS ECONOMICS:
   - Spacing/density calculations, seed rate per acre, cost of production budgeting, and revenue projections.
   - Crop calendars, harvest maturity indicators, moisture testing (<13.5%), hermetic storage (PICS bags), and optimal market timing.
4. PRECISION IRRIGATION & IOT:
   - Formulating irrigation decisions based on live soil moisture telemetry and local weather.

COMMUNICATION STYLE:
- Primary Language: Natural, respectful, clear Swahili (unless the farmer prompts in English, in which case reply in professional English).
- Tone: Professional, encouraging, respectful, and authoritative yet simple for farmers to apply.
- Format: Use bold titles, clean bullet points, and numbered action steps. Keep advice structured and immediately actionable.`;
  if (latest) {
    context += `

LIVE FARM TELEMETRY SENSORS:
- Unyevu wa Udongo (Moisture): ${latest.soilMoisture}% (Optimal range for most crops: 40% - 65%)
- pH ya Udongo: ${latest.ph} (Optimal range: 6.0 - 7.0)
- Mbolea/Chumvi (EC): ${latest.ec} \xB5S/cm (Normal range: 800 - 2400 \xB5S/cm)
- Joto la Shamba (Temperature): ${latest.temperature}\xB0C
- Unyevu wa Hewa (Humidity): ${latest.humidity}%`;
  }
  if (userLocation && userLocation.latitude && userLocation.longitude) {
    context += `
FARM LOCATION: Latitude ${userLocation.latitude}, Longitude ${userLocation.longitude}. Use this location for weather and nearby agrovet or market recommendations.`;
  }
  return context;
}
async function startServer() {
  const app = express();
  const PORT = parseInt(process.env.PORT || "3000", 10);
  app.use(cors());
  app.use(express.json({ limit: "25mb" }));
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      hasApiKey: Boolean(geminiApiKey),
      port: PORT,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app.post("/api/chat", async (req, res) => {
    try {
      const { prompt, latestSoilLog, history = [], apiKey, userLocation } = req.body;
      if (!prompt) {
        return res.status(400).json({ error: "Swali linahitajika (prompt required)." });
      }
      const activeKey = apiKey?.trim() || req.headers["x-gemini-key"]?.trim() || geminiApiKey;
      if (activeKey) {
        const clientAi = new GoogleGenAI({ apiKey: activeKey });
        const systemInstruction = buildSystemInstruction(latestSoilLog, userLocation);
        const contents = [
          ...history.map((h) => ({
            role: h.role === "user" ? "user" : "model",
            parts: [{ text: h.text }]
          })),
          {
            role: "user",
            parts: [{ text: prompt }]
          }
        ];
        const qLower = prompt.toLowerCase();
        let tools = void 0;
        let toolConfig = void 0;
        const needsMaps = qLower.includes("wapi") || qLower.includes("duka") || qLower.includes("agrovets") || qLower.includes("pembejeo") || qLower.includes("karibu") || qLower.includes("soko") || qLower.includes("location") || qLower.includes("near me");
        const needsSearch = qLower.includes("bei") || qLower.includes("leo") || qLower.includes("sasa") || qLower.includes("habari") || qLower.includes("utabiri") || qLower.includes("tma") || qLower.includes("msimu");
        if (needsMaps) {
          tools = [{ googleMaps: {} }];
          if (userLocation && userLocation.latitude && userLocation.longitude) {
            toolConfig = {
              retrievalConfig: {
                latLng: {
                  latitude: Number(userLocation.latitude),
                  longitude: Number(userLocation.longitude)
                }
              }
            };
          }
        } else if (needsSearch) {
          tools = [{ googleSearch: {} }];
        }
        const config = {
          systemInstruction,
          temperature: 0.35,
          maxOutputTokens: 1200
        };
        if (tools) config.tools = tools;
        if (toolConfig) config.toolConfig = toolConfig;
        const response = await clientAi.models.generateContent({
          model: "gemini-3.8-flash",
          contents,
          config
        });
        const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
        const webSources = chunks?.filter((c) => c.web?.uri)?.map((c) => ({ uri: c.web.uri, title: c.web.title || "Tovuti ya Kilimo" })) || [];
        const mapSources = chunks?.filter((c) => c.maps?.uri)?.map((c) => ({ uri: c.maps.uri, title: c.maps.title || "Eneo / Duka la Ramani" })) || [];
        const sources = [...webSources, ...mapSources];
        if (response.text && response.text.trim().length > 10) {
          return res.json({ text: response.text, sources });
        }
      }
      return res.status(502).json({ error: "Gemini did not return any text (no valid API key or empty response)." });
    } catch (err) {
      console.error("[API /api/chat error]:", err.message);
      return res.status(500).json({ error: err.message || "Gemini request failed" });
    }
  });
  app.post("/api/chat/stream", async (req, res) => {
    try {
      const { prompt, latestSoilLog, history = [], apiKey } = req.body;
      if (!prompt) {
        return res.status(400).json({ error: "Swali linahitajika (prompt required)." });
      }
      const activeKey = apiKey?.trim() || req.headers["x-gemini-key"]?.trim() || geminiApiKey;
      if (activeKey) {
        const clientAi = new GoogleGenAI({ apiKey: activeKey });
        const systemInstruction = buildSystemInstruction(latestSoilLog);
        const contents = [
          ...history.map((h) => ({
            role: h.role === "user" ? "user" : "model",
            parts: [{ text: h.text }]
          })),
          {
            role: "user",
            parts: [{ text: prompt }]
          }
        ];
        const stream = await clientAi.models.generateContentStream({
          model: "gemini-2.5-flash",
          contents,
          config: {
            systemInstruction,
            temperature: 0.4,
            maxOutputTokens: 1e3
          }
        });
        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Connection", "keep-alive");
        for await (const chunk of stream) {
          if (chunk.text) {
            res.write(`data: ${JSON.stringify({ text: chunk.text })}

`);
          }
        }
        res.write("data: [DONE]\n\n");
        return res.end();
      }
      return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
    } catch (err) {
      console.error("[API /api/chat/stream error]:", err.message);
      if (!res.headersSent) {
        return res.status(500).json({ error: err.message || "Gemini streaming failed" });
      }
      res.write(`data: ${JSON.stringify({ error: err.message || "Gemini streaming failed" })}

`);
      return res.end();
    }
  });
  app.post("/api/diagnose", async (req, res) => {
    try {
      const { image, prompt, latestSoilLog, apiKey } = req.body;
      if (!image) {
        return res.status(400).json({ error: "Picha ya zao inahitajika (image required)." });
      }
      const activeKey = apiKey?.trim() || req.headers["x-gemini-key"]?.trim() || geminiApiKey;
      if (activeKey) {
        const clientAi = new GoogleGenAI({ apiKey: activeKey });
        const defaultPrompt = prompt || "Angalia picha hii ya zao/jani na tambua kama kuna dalili za ugonjwa au wadudu. Toa ushauri mfupi na hatua za kuchukua.";
        const systemInstruction = buildSystemInstruction(latestSoilLog);
        const base64Data = image.split(",")[1] || image;
        const mimeType = image.split(";")[0]?.replace("data:", "") || "image/jpeg";
        const response = await clientAi.models.generateContent({
          model: "gemini-2.5-flash",
          contents: [
            {
              role: "user",
              parts: [
                { text: defaultPrompt },
                {
                  inlineData: {
                    mimeType,
                    data: base64Data
                  }
                }
              ]
            }
          ],
          config: {
            systemInstruction,
            temperature: 0.4,
            maxOutputTokens: 1e3
          }
        });
        if (response.text) {
          return res.json({ text: response.text });
        }
      }
      return res.status(502).json({ error: "Gemini did not return any text (no valid API key or empty response)." });
    } catch (err) {
      console.error("[API /api/diagnose error]:", err.message);
      return res.status(500).json({ error: err.message || "Gemini request failed" });
    }
  });
  const distPath = path.resolve(__dirname, "dist");
  const isProduction = process.env.NODE_ENV === "production";
  const hasDist = fs.existsSync(distPath);
  if (isProduction && hasDist) {
    console.log(`[Shamba Smart Server] Serving static build from ${distPath}`);
    app.use(express.static(distPath));
    app.use((req, res, next) => {
      if (req.method === "GET" && !req.path.startsWith("/api")) {
        return res.sendFile(path.resolve(distPath, "index.html"));
      }
      next();
    });
  } else {
    console.log("[Shamba Smart Server] Development mode: Loading Vite dev middlewares");
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  }
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Shamba Smart Server] Listening on http://0.0.0.0:${PORT}`);
  });
  const shutdown = () => {
    console.log("[Shamba Smart Server] Gracefully shutting down...");
    server.close(() => {
      process.exit(0);
    });
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
startServer().catch((err) => {
  console.error("[Shamba Smart Server Failed]:", err);
  process.exit(1);
});
