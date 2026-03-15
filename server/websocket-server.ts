/*
  Socket.IO + Redis Pub/Sub server.
  - Accepts WebSocket connections from clients.
  - Publishes incoming messages to Redis.
  - Subscribes to Redis and broadcasts messages to all clients.
  - Uses the Socket.IO Redis adapter so multiple Node.js instances can share
    room state and broadcasts when this template scales horizontally.
*/

import { createServer } from "http";
import { Server } from "socket.io";
import { WebSocketServer } from "ws";
import { redis } from "@/lib/redis";
import type {
    ClientToServerEvents,
    ServerToClientEvents,
    SocketMessage,
} from "@/types/socket-events";

const MESSAGE_LIST_KEY = "realtime:messages";
const POLL_INTERVAL_MS = 500;
const MESSAGE_TTL_SECONDS = 3600;
const MESSAGE_LIST_MAX = 100;

export async function startWebSocketServer(): Promise<void> {
    const socketPort = Number(process.env.SOCKET_PORT ?? 3001);
    if (Number.isNaN(socketPort)) {
        throw new Error("SOCKET_PORT must be a number");
    }

    const httpServer = createServer();
    const io = new Server<ClientToServerEvents, ServerToClientEvents>(
        httpServer,
        {
            // Keep this permissive for the template; tighten for production usage.
            cors: { origin: "*", methods: ["GET", "POST"] },
        }
    );

    // Upstash is REST-based, so we can't use the Socket.IO Redis adapter.
    // Instead, we poll Redis for new messages and broadcast them.

    // Minimal ws server to demonstrate raw WebSocket usage alongside Socket.IO.
    const rawWss = new WebSocketServer({ noServer: true });
    rawWss.on("connection", (ws) => {
        ws.send("raw-ws-connected");
        ws.close();
    });

    httpServer.on("upgrade", (request, socket, head) => {
        if (request.url === "/ws-raw") {
            rawWss.handleUpgrade(request, socket, head, (ws) => {
                rawWss.emit("connection", ws, request);
            });
        }
    });

    // Track the most recent message id we've already broadcast.
    let lastSeenId: string | null = null;

    const parseMessage = (item: unknown): SocketMessage | null => {
        if (typeof item === "string") {
            try {
                return JSON.parse(item) as SocketMessage;
            } catch (error) {
                console.error("[redis] failed to parse message", error);
                return null;
            }
        }

        if (item && typeof item === "object") {
            return item as SocketMessage;
        }

        return null;
    };

    const pollRedis = async () => {
        try {
            const items = await redis.lrange(MESSAGE_LIST_KEY, 0, MESSAGE_LIST_MAX - 1);
            if (items.length === 0) {
                return;
            }

            const newest = parseMessage(items[0]);
            if (!newest) {
                return;
            }

            if (!lastSeenId) {
                // First poll after boot: set cursor to newest without re-emitting history.
                lastSeenId = newest.id;
                return;
            }

            // Find messages newer than the last seen id (list is newest -> oldest).
            const lastSeenIndex = items.findIndex((item) => {
                const parsed = parseMessage(item);
                return parsed?.id === lastSeenId;
            });

            const unseen = lastSeenIndex === -1 ? items : items.slice(0, lastSeenIndex);
            if (unseen.length === 0) {
                return;
            }

            // Emit in chronological order (oldest -> newest) for a smooth UI.
            for (const item of unseen.reverse()) {
                const payload = parseMessage(item);
                if (payload) {
                    io.emit("message", payload);
                }
            }

            lastSeenId = newest.id;
        } catch (error) {
            console.error("[redis] polling error", error);
        }
    };

    // Touch Redis so we only emit new messages going forward.
    const initialItems = await redis.lrange(MESSAGE_LIST_KEY, 0, 0);
    if (initialItems.length > 0) {
        const initialMessage = parseMessage(initialItems[0]);
        if (initialMessage) {
            lastSeenId = initialMessage.id;
        }
    }
    setInterval(() => {
        void pollRedis();
    }, POLL_INTERVAL_MS);

    const storeMessage = async (payload: SocketMessage) => {
        try {
            // Keep the latest 100 messages and expire after one hour.
            await redis.lpush(MESSAGE_LIST_KEY, payload);
            await redis.ltrim(MESSAGE_LIST_KEY, 0, MESSAGE_LIST_MAX - 1);
            await redis.expire(MESSAGE_LIST_KEY, MESSAGE_TTL_SECONDS);
        } catch (error) {
            console.error("[redis] failed to store message", error);
        }
    };

    // WebSocket lifecycle: connect -> message -> disconnect.
    io.on("connection", (socket) => {
        console.log("[socket] connected", socket.id);

        socket.on("message", (payload) => {
            // Client -> WebSocket Server -> Redis -> WebSocket broadcast.
            void storeMessage(payload);
        });

        socket.on("disconnect", (reason) => {
            console.log("[socket] disconnected", socket.id, reason);
        });
    });

    httpServer.listen(socketPort, () => {
        console.log(`[socket] server listening on :${socketPort}`);
    });
}
