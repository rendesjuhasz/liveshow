import { Logger } from "@nestjs/common";
import { join } from "path";
import { Worker } from "worker_threads";

const log = new Logger("HangLog");

type PendingCall = {
    id: number;
    kind: string;
    label: string;
    started: number;
};

const pending = new Map<number, PendingCall>();
let nextId = 0;
let watch: Worker | null = null;

function clip(value: string) {
    return String(value || "").replace(/\s+/g, " ").slice(0, 100);
}

function lines() {
    const now = Date.now();
    return [...pending.values()]
        .sort((a, b) => a.started - b.started)
        .slice(0, 20)
        .map((row) => `${row.kind} ${row.label} ${now - row.started}ms`);
}

function publish() {
    if (!watch) return;
    try {
        watch.postMessage({ type: "pending", lines: lines() });
    } catch {
        /* a figyelő szál már leállt */
    }
}

/** Egy külső vagy adatbázis-hívás, amíg tart. A végén hívott függvény kiveszi a listából. */
export function trackCall(kind: string, label: string) {
    const row: PendingCall = {
        id: ++nextId,
        kind: clip(kind),
        label: clip(label),
        started: Date.now(),
    };
    pending.set(row.id, row);
    publish();
    let closed = false;
    return () => {
        if (closed) return;
        closed = true;
        pending.delete(row.id);
        const ms = Date.now() - row.started;
        publish();
        if (ms >= 1000) {
            log.warn(`lassú hívás ${row.kind} ${row.label} ${ms}ms`);
        }
    };
}

export async function tracked<T>(kind: string, label: string, work: () => Promise<T>): Promise<T> {
    const end = trackCall(kind, label);
    try {
        return await work();
    } finally {
        end();
    }
}

export function startHangWatch() {
    if (watch) return;
    try {
        watch = new Worker(join(__dirname, "hang-watch.js"));
        watch.on("error", (err) => {
            log.warn(`A függőhívás-figyelő leállt: ${err?.message || err}`);
        });
        watch.unref();
        const beat = setInterval(() => {
            try {
                watch?.postMessage({ type: "ping" });
                publish();
            } catch {
                /* a folyamat épp leáll */
            }
        }, 500);
        beat.unref();
    } catch (err: any) {
        log.warn(`A függőhívás-figyelő nem indult: ${err?.message || err}`);
    }
}
