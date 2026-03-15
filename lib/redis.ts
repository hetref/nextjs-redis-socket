/*
    Upstash Redis setup for the Socket.IO demo.
    Upstash uses a REST API instead of a direct TCP connection, which makes it
    friendly for serverless environments and avoids managing open sockets.
*/

import { Redis } from "@upstash/redis";

const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

if (!redisUrl || !redisToken) {
    throw new Error(
        "Missing Upstash config. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN."
    );
}

// Shared REST client used to store and read message history.
export const redis = new Redis({
    url: redisUrl,
    token: redisToken,
});
