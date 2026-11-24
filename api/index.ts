import type { IncomingMessage, ServerResponse } from "http";
import { createApp } from "../server.js";

type AppInstance = Awaited<ReturnType<typeof createApp>>;

let appPromise: Promise<AppInstance> | null = null;

async function getApp(): Promise<AppInstance["app"]> {
  if (!appPromise) {
    appPromise = createApp({ serverless: true }).catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  const instance = await appPromise;
  return instance.app;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const app = await getApp();
    app(req as unknown as Parameters<typeof app>[0], res as unknown as Parameters<typeof app>[1]);
  } catch (err) {
    console.error("[Vercel API Handler Error]:", err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : "Backend initialization failed.",
        })
      );
    }
  }
}
