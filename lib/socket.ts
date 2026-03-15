/*
  Starts the Socket.IO server once per Node.js process.
  Next.js may load modules multiple times in development, so we guard the
  bootstrap to prevent duplicate WebSocket servers.
*/

import { startWebSocketServer } from "../server/websocket-server";

declare global {
    var __socketServerStarted: boolean | undefined;
}

export function ensureSocketServer(): void {
    if (typeof window !== "undefined") {
        return;
    }

    if (globalThis.__socketServerStarted) {
        return;
    }

    globalThis.__socketServerStarted = true;
    void startWebSocketServer();
}
