import { parentPort } from "worker_threads";

let lastPing = Date.now();
let pending: string[] = [];
let lastLoggedSilent = 0;

parentPort?.on("message", (msg: { type?: string; lines?: string[] }) => {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "ping") lastPing = Date.now();
    if (msg.type === "pending" && Array.isArray(msg.lines)) pending = msg.lines.slice(0, 20);
});

const timer = setInterval(() => {
    const silent = Date.now() - lastPing;
    if (silent < 2000) {
        lastLoggedSilent = 0;
        return;
    }
    if (lastLoggedSilent !== 0 && silent - lastLoggedSilent < 5000) return;
    lastLoggedSilent = silent;
    const list = pending.length ? pending.join(" | ") : "nincs";
    console.warn(`[HangLog] a program ${silent}ms óta nem lép tovább, függő hívások: ${list}`);
}, 1000);

timer.unref();
