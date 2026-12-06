import { isStaleLiveFlag } from "./stale-live";

describe("isStaleLiveFlag", () => {
    const now = new Date("2026-12-06T12:00:00.000Z");

    it("keeps a live show whose planned end is still ahead", () => {
        expect(
            isStaleLiveFlag(
                { live: true, endTime: new Date("2026-12-06T13:00:00.000Z") },
                now,
            ),
        ).toBe(false);
    });

    it("clears a live flag only after the planned end", () => {
        expect(
            isStaleLiveFlag(
                { live: true, endTime: new Date("2026-11-26T12:00:00.000Z") },
                now,
            ),
        ).toBe(true);
    });

    it("leaves a show alone when it is not live or has no end", () => {
        expect(isStaleLiveFlag({ live: false, endTime: new Date("2026-11-01T00:00:00.000Z") }, now)).toBe(
            false,
        );
        expect(isStaleLiveFlag({ live: true, endTime: null }, now)).toBe(false);
    });
});
