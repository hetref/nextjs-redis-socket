"use client";

/*
  Minimal Redis + Socket.IO demo UI.
  - Connects to the Socket.IO server.
  - Emits a message event.
  - Displays messages broadcast through Redis Pub/Sub.
*/

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  SocketMessage,
} from "../types/socket-events";

const SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:3001";

export default function Home() {
  const socketRef = useRef<
    Socket<ServerToClientEvents, ClientToServerEvents> | undefined
  >(undefined);
  const [status, setStatus] = useState<"connected" | "disconnected">(
    "disconnected"
  );
  const [text, setText] = useState("");
  const [messages, setMessages] = useState<SocketMessage[]>([]);

  useEffect(() => {
    const loadHistory = async () => {
      try {
        const response = await fetch("/api/messages");
        if (!response.ok) {
          return;
        }
        const history = (await response.json()) as SocketMessage[];
        setMessages(history);
      } catch {
        // History is optional; live updates still work if it fails.
      }
    };

    void loadHistory();

    const socket = io(SOCKET_URL, {
      transports: ["websocket"],
    });

    socketRef.current = socket;

    socket.on("connect", () => setStatus("connected"));
    socket.on("disconnect", () => setStatus("disconnected"));
    socket.on("message", (payload) => {
      setMessages((current) => [payload, ...current]);
    });

    return () => {
      socket.off("connect");
      socket.off("disconnect");
      socket.off("message");
      socket.disconnect();
    };
  }, []);

  // Emit a message to the Socket.IO server (which publishes to Redis).
  const handleSend = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }

    if (!socketRef.current?.connected) {
      return;
    }

    const payload: SocketMessage = {
      id: crypto.randomUUID(),
      text: trimmed,
      sentAt: new Date().toISOString(),
      from: "browser",
    };

    socketRef.current.emit("message", payload);
    setText("");
  };

  return (
    <div className="min-h-screen bg-zinc-50 px-6 py-10 text-zinc-900">
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <header className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h1 className="text-2xl font-semibold tracking-tight">
            Redis + Socket.IO Realtime Demo
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            This page connects to the WebSocket server and shows messages
            broadcast through Redis Pub/Sub.
          </p>
          <div className="mt-4 inline-flex items-center gap-2 text-sm">
            <span
              className={`h-2 w-2 rounded-full ${status === "connected" ? "bg-emerald-500" : "bg-rose-500"
                }`}
            />
            <span className="font-medium">
              {status === "connected" ? "Connected" : "Disconnected"}
            </span>
          </div>
        </header>

        <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <label className="text-sm font-medium" htmlFor="message">
            Message
          </label>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <input
              id="message"
              className="w-full rounded-xl border border-zinc-200 px-4 py-2 text-sm focus:border-zinc-400 focus:outline-none"
              placeholder="Type a message to broadcast..."
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <button
              type="button"
              className="rounded-xl bg-zinc-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800"
              onClick={handleSend}
            >
              Send
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-semibold text-zinc-700">
            Live Messages
          </h2>
          <div className="mt-4 flex flex-col gap-3">
            {messages.length === 0 ? (
              <p className="text-sm text-zinc-500">
                No messages yet. Open a second tab and send one.
              </p>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  className="rounded-xl border border-zinc-100 bg-zinc-50 px-4 py-3 text-sm"
                >
                  <div className="flex items-center justify-between text-xs text-zinc-500">
                    <span>{message.from}</span>
                    <span>{new Date(message.sentAt).toLocaleTimeString()}</span>
                  </div>
                  <p className="mt-2 text-zinc-900">{message.text}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
