"use client";

import { useEffect, useState } from "react";
import { getEventCountdown } from "@/lib/event-countdown";
import type { MediaItem } from "@/lib/media";
import { useT } from "@/lib/i18n/I18nProvider";

export function useEventCountdown(item: MediaItem) {
    const { t } = useT();
    const [now, setNow] = useState<number | null>(null);
    const raw = now == null ? null : getEventCountdown(item, now);
    const countdown = raw
        ? { ...raw, label: t(raw.key).replace("{n}", String(raw.n ?? "")) }
        : null;
    const tickMs = countdown?.tickMs ?? 0;

    useEffect(() => {
        setNow(Date.now());
    }, [item.startTime, item.live, item.ended]);

    useEffect(() => {
        if (tickMs <= 0) return;
        const id = window.setInterval(() => setNow(Date.now()), tickMs);
        return () => window.clearInterval(id);
    }, [tickMs, item.startTime, item.live, item.ended]);

    return countdown;
}
