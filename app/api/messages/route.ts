/*
  API route for retrieving message history from Upstash Redis.
  - Reads the latest messages from the Redis list.
  - Parses stored JSON (or object) values into SocketMessage objects.
*/

import { NextResponse } from "next/server";
import { redis } from "@/lib/redis";
import type { SocketMessage } from "@/types/socket-events";

const MESSAGE_LIST_KEY = "realtime:messages";
const MESSAGE_LIST_MAX = 100;

const parseMessage = (item: unknown): SocketMessage | null => {
    if (typeof item === "string") {
        try {
            return JSON.parse(item) as SocketMessage;
        } catch {
            return null;
        }
    }

    if (item && typeof item === "object") {
        return item as SocketMessage;
    }

    return null;
};

export async function GET() {
    const items = await redis.lrange(MESSAGE_LIST_KEY, 0, MESSAGE_LIST_MAX - 1);
    const messages = items
        .map(parseMessage)
        .filter((message): message is SocketMessage => Boolean(message));

    return NextResponse.json(messages);
}