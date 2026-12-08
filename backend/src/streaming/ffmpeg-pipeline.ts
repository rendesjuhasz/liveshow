import {
    Injectable,
    NotFoundException,
} from "@nestjs/common";
import { execFile, type ExecFileOptions } from "child_process";
import { promisify } from "util";
import { posterSeekSeconds } from "./show-poster";
import { promises as fsp } from "fs";
import * as path from "path";
import {
    ensureStreamOutputDir,
    getArchiveFile,
    getArchivePublicPath,
    getHlsPlaylistFile,
    getRecordingFile,
    getRecordingPublicPath,
} from "./hls-paths";
import { fileSize, fileStat, pathExists } from "./fs-async";
import { trackCall } from "../ops/hang-log";

const execFileBare = promisify(execFile);
function execFileAsync(cmd: string, args: string[], opts: ExecFileOptions) {
    const end = trackCall(cmd, cmd);
    return execFileBare(cmd, args, opts).finally(() => end());
}
const ARCHIVE_TIMEOUT_MS = 30 * 60_000;
const ARCHIVE_MAX_BUFFER = 32 * 1024 * 1024;
const PROBE_TIMEOUT_MS = 10_000;
const ARCHIVE_THREADS = "1";

function ffmpegRunOpts(timeout: number, maxBuffer: number) {
    return {
        timeout,
        maxBuffer,
        killSignal: "SIGKILL" as const,
        windowsHide: true,
    };
}

function writingFile(output: string) {
    const dir = path.dirname(output);
    const base = path.basename(output, path.extname(output));
    return path.join(dir, `${base}.writing.mp4`);
}

async function replaceWithTemp(temp: string, output: string) {
    try {
        await fsp.rename(temp, output);
    } catch (err: unknown) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code !== "EEXIST" && code !== "EPERM") throw err;
        await fsp.rm(output, { force: true });
        await fsp.rename(temp, output);
    }
}

@Injectable()
export class FfmpegPipeline {
    async generateArchive(streamId: string): Promise<string> {
        ensureStreamOutputDir(streamId);

        const recording = getRecordingFile(streamId);
        const playlist = getHlsPlaylistFile(streamId);
        const output = getArchiveFile(streamId);

        const recSize = await fileSize(recording);
        const hasRecording = recSize >= 1024;
        const hasPlaylist = await pathExists(playlist);
        let playlistHasSegments = false;
        if (hasPlaylist) {
            const text = await fsp.readFile(playlist, "utf8");
            const names = text
                .split("\n")
                .map((line) => line.trim())
                .filter((name) => name && !name.startsWith("#"));
            for (const name of names) {
                if (await pathExists(path.join(path.dirname(playlist), path.basename(name)))) {
                    playlistHasSegments = true;
                    break;
                }
            }
        }

        if (!hasRecording && !playlistHasSegments) {
            throw new NotFoundException(
                "Nincs rögzített videó. Archívum csak akkor készül, ha az adás alatt tényleges kép/hang érkezik (például OBS).",
            );
        }

        const input = hasRecording ? recording : playlist;
        const beforeInput = hasRecording ? [] : ["-allowed_extensions", "ALL"];
        const temp = writingFile(output);
        const opts = ffmpegRunOpts(ARCHIVE_TIMEOUT_MS, ARCHIVE_MAX_BUFFER);
        let committed = false;
        try {
            await fsp.rm(temp, { force: true }).catch(() => undefined);
            let ready = false;
            try {
                await execFileAsync(
                    "ffmpeg",
                    ["-y", "-hide_banner", "-loglevel", "error", ...beforeInput, "-i", input, "-c", "copy", temp],
                    opts,
                );
                ready = await this.outputReady(temp);
            } catch {
                ready = false;
            }
            if (!ready) {
                await fsp.rm(temp, { force: true }).catch(() => undefined);
                await execFileAsync(
                    "ffmpeg",
                    [
                        "-y",
                        "-hide_banner",
                        "-loglevel",
                        "error",
                        "-threads",
                        ARCHIVE_THREADS,
                        ...beforeInput,
                        "-i",
                        input,
                        "-c:v",
                        "libx264",
                        "-preset",
                        "veryfast",
                        "-c:a",
                        "aac",
                        temp,
                    ],
                    opts,
                );
                ready = await this.outputReady(temp);
            }
            if (!ready) {
                throw new NotFoundException("Az FFmpeg nem hozta létre az archívumot.");
            }
            await replaceWithTemp(temp, output);
            committed = true;
        } catch (err) {
            if (!committed) await fsp.rm(temp, { force: true }).catch(() => undefined);
            throw err;
        }

        return output;
    }

    async ingestUploadedVideo(streamId: string, sourcePath: string) {
        ensureStreamOutputDir(streamId);
        const output = getArchiveFile(streamId);
        const ext = path.extname(sourcePath).toLowerCase();
        const opts = ffmpegRunOpts(ARCHIVE_TIMEOUT_MS, ARCHIVE_MAX_BUFFER);
        const copyFirst = ext === ".mp4" || ext === ".m4v";
        const temp = writingFile(output);
        let committed = false;
        try {
            await fsp.rm(temp, { force: true }).catch(() => undefined);
            let ready = false;
            if (copyFirst) {
                try {
                    await execFileAsync(
                        "ffmpeg",
                        ["-y", "-hide_banner", "-loglevel", "error", "-i", sourcePath, "-c", "copy", "-movflags", "+faststart", temp],
                        opts,
                    );
                    ready = await this.outputReady(temp);
                } catch {
                    ready = false;
                }
            }
            if (!ready) {
                await fsp.rm(temp, { force: true }).catch(() => undefined);
                await execFileAsync(
                    "ffmpeg",
                    [
                        "-y",
                        "-hide_banner",
                        "-loglevel",
                        "error",
                        "-threads",
                        ARCHIVE_THREADS,
                        "-i",
                        sourcePath,
                        "-c:v",
                        "libx264",
                        "-preset",
                        "veryfast",
                        "-c:a",
                        "aac",
                        "-movflags",
                        "+faststart",
                        temp,
                    ],
                    opts,
                );
                ready = await this.outputReady(temp);
            }
            if (!ready) {
                throw new NotFoundException("A videó feldolgozása nem sikerült. Próbáld MP4 formátumban.");
            }
            await replaceWithTemp(temp, output);
            committed = true;
        } catch (err) {
            if (!committed) await fsp.rm(temp, { force: true }).catch(() => undefined);
            throw err;
        }
        return output;
    }

    async extractPoster(videoPath: string, destPath: string, durationSec = 0) {
        const seek = posterSeekSeconds(durationSec);
        await fsp.mkdir(path.dirname(destPath), { recursive: true });
        const opts = ffmpegRunOpts(60_000, 2 * 1024 * 1024);
        const args = (ss: number) => [
            "-y",
            ...(ss > 0 ? ["-ss", ss.toFixed(2)] : []),
            "-i",
            videoPath,
            "-frames:v",
            "1",
            "-vf",
            "scale=1280:-2",
            "-q:v",
            "3",
            destPath,
        ];
        try {
            await execFileAsync("ffmpeg", args(seek), opts);
        } catch {
            await execFileAsync("ffmpeg", args(0), opts);
        }
        if ((await fileSize(destPath)) < 200) {
            throw new Error("A borítókép nem készült el.");
        }
        return destPath;
    }

    async probeMedia(filePath: string): Promise<{ ok: boolean; seconds: number }> {
        if (!filePath) return { ok: false, seconds: 0 };
        try {
            const { stdout } = await execFileAsync(
                "ffprobe",
                ["-v", "error", "-show_entries", "format=duration", "-of", "default=nk=1:nw=1", filePath],
                ffmpegRunOpts(PROBE_TIMEOUT_MS, 1024 * 1024),
            );
            const n = Number(String(stdout || "").trim());
            if (!Number.isFinite(n) || n <= 0) return { ok: false, seconds: 0 };
            return { ok: true, seconds: Math.round(n) };
        } catch {
            return { ok: false, seconds: 0 };
        }
    }

    async probeDurationSeconds(filePath: string): Promise<number> {
        const probe = await this.probeMedia(filePath);
        return probe.ok ? probe.seconds : 0;
    }

    private async outputReady(filePath: string) {
        if ((await fileSize(filePath)) < 1024) return false;
        return (await this.probeMedia(filePath)).ok;
    }

    async getArchiveInfo(streamId: string) {
        const archivePath = getArchiveFile(streamId);
        const archiveStat = await fileStat(archivePath);
        if (archiveStat && archiveStat.size >= 1024) {
            return {
                exists: true,
                streamId,
                filePath: archivePath,
                publicPath: getArchivePublicPath(streamId),
                size: archiveStat.size,
                createdAt: archiveStat.mtime.toISOString(),
            };
        }

        const recordingPath = getRecordingFile(streamId);
        const recordingStat = await fileStat(recordingPath);
        if (recordingStat && recordingStat.size >= 1024) {
            return {
                exists: true,
                streamId,
                filePath: recordingPath,
                publicPath: getRecordingPublicPath(streamId),
                size: recordingStat.size,
                createdAt: recordingStat.mtime.toISOString(),
            };
        }

        return {
            exists: false,
            streamId,
            filePath: null,
            publicPath: getArchivePublicPath(streamId),
            size: 0,
            createdAt: null,
        };
    }

    async deleteArchive(streamId: string) {
        const filePath = getArchiveFile(streamId);
        if (await pathExists(filePath)) {
            await fsp.unlink(filePath);
        }
        return this.getArchiveInfo(streamId);
    }

    getLivePlaylistPath(streamId: string) {
        ensureStreamOutputDir(streamId);
        return getHlsPlaylistFile(streamId);
    }
}
