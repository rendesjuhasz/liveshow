import { PrismaService } from "../prisma/prisma.service";
import { setShowStatus } from "./show-status-db";

const MISSED_REASON = "Az élő adás véget ért, a kérdés nem került sorra.";

export function isStaleLiveFlag(
    show: { live?: boolean | null; endTime?: Date | string | null },
    now = new Date(),
) {
    if (!show.live || !show.endTime) return false;
    const end = new Date(show.endTime).getTime();
    return Number.isFinite(end) && end < now.getTime();
}

/** Drop a live flag after the publisher is gone, or on startup when the planned end has passed. */
export async function endLiveShow(prisma: PrismaService, showId: string) {
    const id = String(showId || "").trim();
    if (!id) return [] as string[];
    const show = await prisma.show.findUnique({
        where: { id },
        select: { id: true, live: true, streamId: true, wentLiveAt: true },
    });
    if (!show?.live) return [] as string[];

    await prisma.show.update({
        where: { id: show.id },
        data: { live: false },
    });
    const streamId = String(show.streamId || "").trim();
    if (streamId) {
        await prisma.stream
            .updateMany({
                where: { streamKey: streamId },
                data: { isLive: false },
            })
            .catch(() => undefined);
    }
    if (show.wentLiveAt) {
        await setShowStatus(prisma, show.id, "archived").catch(() => undefined);
    }

    const rows = await prisma.$queryRaw<{ id: string }[]>`
        UPDATE "Question"
        SET status = 'missed',
            "reviewedAt" = NOW(),
            "filterReason" = ${MISSED_REASON}
        WHERE "showId" = ${show.id} AND status IN ('pending', 'approved')
        RETURNING id
    `.catch(() => [] as { id: string }[]);
    await prisma.$executeRaw`
        UPDATE "Show" SET "liveQuestionTopicKey" = NULL WHERE id = ${show.id}
    `.catch(() => undefined);
    return rows.map((row) => row.id);
}

export async function endStaleLiveShows(prisma: PrismaService, now = new Date()) {
    const rows = await prisma.show.findMany({
        where: { live: true, endTime: { lt: now } },
        select: { id: true },
    });
    const ended: { showId: string; questionIds: string[] }[] = [];
    for (const row of rows) {
        const questionIds = await endLiveShow(prisma, row.id);
        ended.push({ showId: row.id, questionIds });
    }
    return ended;
}
