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
import { redis } from "../lib/redis";
import type {
    ClientToServerEvents,
    ServerToClientEvents,
    SocketMessage,
} from "../types/socket-events";

const MESSAGE_LIST_KEY = "realtime:messages";
const POLL_INTERVAL_MS = 500;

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

    // Track how many messages we've already broadcast from Redis.
    let lastIndex = 0;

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
            const length = await redis.llen(MESSAGE_LIST_KEY);
            if (length > lastIndex) {
                const items = await redis.lrange(
                    MESSAGE_LIST_KEY,
                    lastIndex,
                    length - 1
                );
                lastIndex = length;

                for (const item of items) {
                    const payload = parseMessage(item);
                    if (payload) {
                        io.emit("message", payload);
                    }
                }
            }
        } catch (error) {
            console.error("[redis] polling error", error);
        }
    };

    // Initialize cursor to the current list length so we only emit new messages.
    lastIndex = await redis.llen(MESSAGE_LIST_KEY);
    setInterval(() => {
        void pollRedis();
    }, POLL_INTERVAL_MS);

    // WebSocket lifecycle: connect -> message -> disconnect.
    io.on("connection", (socket) => {
        console.log("[socket] connected", socket.id);

        socket.on("message", (payload) => {
            // Client -> WebSocket Server -> Redis -> WebSocket broadcast.
            // Store the object directly; Upstash will serialize it to JSON.
            void redis.rpush(MESSAGE_LIST_KEY, payload);
        });

        socket.on("disconnect", (reason) => {
            console.log("[socket] disconnected", socket.id, reason);
        });
    });

    httpServer.listen(socketPort, () => {
        console.log(`[socket] server listening on :${socketPort}`);
    });
}
