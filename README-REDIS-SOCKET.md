# Upstash Redis + WebSocket Template (Next.js + Socket.IO)

This project demonstrates a minimal real-time setup using Upstash Redis (REST) and Socket.IO.
The intent is to keep the architecture clean and reusable as a starting template.

## How It Works

- Clients connect to a Socket.IO server running on a separate port.
- When a client emits a `message` event, the server writes it to Upstash Redis.
- The server polls Redis for new messages and broadcasts them to all connected clients.
- The UI loads message history from the API route before listening for live updates.
- This keeps the architecture simple while still allowing multiple instances to
  read the same Redis-backed message stream.

## Redis Message Flow

1. Browser emits `message` to Socket.IO server.
2. Server `LPUSH`es the message into `realtime:messages`, `LTRIM`s to 100 items,
   and `EXPIRE`s the key for 1 hour.
3. Server polls Redis for new list items.
4. Server broadcasts new messages to all Socket.IO clients.
5. On page load, the UI fetches `/api/messages` to render history immediately.

## Environment Variables

Set these in `.env` (examples included in the file):

- `UPSTASH_REDIS_REST_URL` - Upstash Redis REST URL.
- `UPSTASH_REDIS_REST_TOKEN` - Upstash Redis REST token.
- `SOCKET_PORT` - Port for the Socket.IO server (default 3001).
- `NEXT_PUBLIC_SOCKET_URL` - Client URL for Socket.IO (e.g. http://localhost:3001).

## Message History API

`GET /api/messages` returns the latest messages stored in Redis. The UI calls
this endpoint on page load so refreshes and new tabs show existing messages.

## Retention Policy

Messages are kept in Redis for 1 hour and the list is capped at 100 entries.
This keeps storage bounded while still allowing a short-lived history across
refreshes.

## Running Locally

1. Create an Upstash Redis database.
2. Update `.env` with your Upstash REST URL and token.
3. Install dependencies and start Next.js:

```bash
npm install
npm run dev
```

Open two browser tabs at http://localhost:3000 and send messages. Each tab
should receive the message instantly.

## Reusing This Template

- Copy the `lib/redis.ts`, `lib/socket.ts`, `server/websocket-server.ts`, and
  `types/socket-events.ts` files into your new project.
- Update `NEXT_PUBLIC_SOCKET_URL` and Redis env values.
- Ensure the Socket.IO server is started once on the server side.

## Scaling Explanation

Each server instance polls the same Redis list. When a message is added, every
instance sees it and broadcasts it to its connected clients. This keeps the
real-time flow working across multiple Node.js instances without TCP Pub/Sub.
