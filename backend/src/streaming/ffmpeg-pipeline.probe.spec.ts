import { mkdtemp, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";
import { FfmpegPipeline } from "./ffmpeg-pipeline";

describe("FfmpegPipeline probe", () => {
    jest.setTimeout(15_000);

    it("returns 0 quickly when the file is not a video", async () => {
        const dir = await mkdtemp(path.join(tmpdir(), "ls-probe-"));
        const file = path.join(dir, "note.txt");
        await writeFile(file, "ez nem video");
        const pipeline = new FfmpegPipeline();
        const started = Date.now();
        try {
            const seconds = await pipeline.probeDurationSeconds(file);
            expect(seconds).toBe(0);
            expect(Date.now() - started).toBeLessThan(9_000);
        } finally {
            await rm(dir, { recursive: true, force: true });
        }
    });
});
