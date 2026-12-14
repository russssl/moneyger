import { createClient, type RedisClientType } from "redis";
import { env } from "@/env";

const client = createClient({
  url: env.REDIS_URL,
  // Fail commands while disconnected instead of queueing them, so an outage can't stall requests
  disableOfflineQueue: true,
  socket: {
    connectTimeout: 2000,
    reconnectStrategy: (retries) => Math.min(retries * 200, 5000),
  },
});

client.on("error", (err) => {
  console.error("Redis Client Error", err);
});

const WAIT_FOR_READY_MS = 1000;
// After a wait that timed out, fail at once for a while instead of making every request wait
const FAIL_FAST_MS = 5000;

let started = false;
let waiting: Promise<void> | null = null;
let unavailableSince = 0;

function waitForReady() {
  waiting ??= new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      client.off("ready", done);
      resolve();
    };
    const timer = setTimeout(done, WAIT_FOR_READY_MS);
    client.on("ready", done);
  }).finally(() => { waiting = null; });
  return waiting;
}

/** The connected client. Throws "Redis unavailable" rather than waiting for a connection that may never come. */
export async function redis(): Promise<RedisClientType> {
  if (!started) {
    started = true;
    // Keeps reconnecting in the background; callers never wait on it directly
    client.connect().catch((error) => console.error("Redis connect failed:", error));
  }
  if (!client.isReady && Date.now() - unavailableSince > FAIL_FAST_MS) {
    await waitForReady();
    if (!client.isReady) unavailableSince = Date.now();
  }
  if (!client.isReady) throw new Error("Redis unavailable");
  return client as RedisClientType;
}
