/**
 * The export pipeline in the browser: the studio's offline renderer gives frames and mixed audio, Mediabunny encodes them (WebCodecs
 * H.264 + AAC, Opus as a fallback) and muxes an MP4, and the bytes go to the plugin's server route at their offsets (StreamTarget).
 * Every `await` on a source respects the encoder / writer backpressure, so memory stays flat however long the film is.
 */
import { AudioBufferSource, CanvasSource, Mp4OutputFormat, Output, Quality, StreamTarget, canEncodeAudio, canEncodeVideo, type StreamTargetChunk } from 'mediabunny';
import type { HostApi, OfflineRenderSession } from '../../../../shared/plugins/api';
import { AUDIO_BITRATE, OUTRO_SECONDS, type ExportSettings, videoBitrate } from '../settings';
import { loadWordmark, paintOutro } from './outro';

const PLUGIN = 'mp4-export';
/** Audio is mixed and encoded in pieces of this many seconds, interleaved with the video (no 10-minute float buffer). */
const AUDIO_CHUNK = 10;

export interface Progress {
  frame: number;
  frames: number;
  /** Output seconds done / total. */
  done: number;
  total: number;
  scene: string;
  /** The frame just rendered (for a preview). */
  canvas: HTMLCanvasElement | null;
}

export interface ExportResult {
  id: string;
  size: number;
  name: string;
  url: string;
  width: number;
  height: number;
  duration: number;
  frames: number;
  audio: boolean;
  warnings: string[];
}

export class ExportCancelled extends Error {
  constructor() {
    super('已取消');
  }
}

async function api(host: HostApi, path: string, init?: RequestInit): Promise<Response> {
  const res = await host.fetchPlugin(PLUGIN, path, init);
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      msg = ((await res.json()) as { error?: string }).error ?? msg;
    } catch { /* not JSON */ }
    throw new Error(msg);
  }
  return res;
}

/** Whether this browser can encode the output at all (H.264 at that size). */
export async function checkSupport(width: number, height: number, fps: number): Promise<string | null> {
  if (typeof VideoEncoder === 'undefined') return '这个浏览器不支持 WebCodecs 视频编码，请用新版 Edge 或 Chrome 导出。';
  const ok = await canEncodeVideo('avc', { width, height, frameRate: fps, bitrate: videoBitrate(width, height, fps) });
  return ok ? null : `这个浏览器 / 显卡不能编码 ${width}×${height} 的 H.264，请换用 720p，或用新版 Edge / Chrome。`;
}

/** The unfinished export of this page, if any: removed if the page goes away mid-way (navigation, closed tab). */
let unfinished: string | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    if (unfinished) void fetch(`/api/plugins/${PLUGIN}/jobs/${unfinished}`, { method: 'DELETE', keepalive: true }).catch(() => undefined);
  });
}

export async function runExport(host: HostApi, s: ExportSettings, title: string, onProgress: (p: Progress) => void, signal: AbortSignal): Promise<ExportResult> {
  const check = () => {
    if (signal.aborted) throw new ExportCancelled();
  };
  const session: OfflineRenderSession = await host.render.openOffline({ projectId: s.projectId, sceneIds: s.sceneIds, height: s.height, fps: s.fps, wide: s.wide, hud: s.hud, seed: 1 });
  let jobId: string | null = null;
  let output: Output | null = null;
  try {
    check();
    if (session.frameCount === 0) throw new Error('选中的范围里没有可导出的画面。');
    const unsupported = await checkSupport(session.width, session.height, session.fps);
    if (unsupported) throw new Error(unsupported);
    const warnings: string[] = [];
    const stand = session.unavailableModels();
    if (stand.length > 0) warnings.push(`${stand.join('、')} 缺 Cubism 2 运行时，导出里以占位显示。`);
    jobId = ((await (await api(host, 'jobs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title }) })).json()) as { id: string }).id;
    const id = jobId;
    unfinished = id;
    const writable = new WritableStream<StreamTargetChunk>({
      write: async (chunk) => {
        await api(host, `jobs/${id}/chunk?pos=${chunk.position}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: chunk.data });
      },
    });
    output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: new StreamTarget(writable, { chunked: true, chunkSize: 8 * 1024 * 1024 }) });
    const first = await session.next();
    if (!first) throw new Error('没有可导出的画面。');
    const video = new CanvasSource(first.canvas, {
      codec: 'avc', quality: new Quality({ bitrate: videoBitrate(session.width, session.height, session.fps), bitrateMode: 'variable' }), keyFrameInterval: 2, latencyMode: 'quality',
    });
    output.addVideoTrack(video, { frameRate: session.fps });
    let audio: AudioBufferSource | null = null;
    if (session.hasAudio) {
      const codec = (await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: session.audioRate, bitrate: AUDIO_BITRATE })) ? 'aac' : (await canEncodeAudio('opus', { numberOfChannels: 2, sampleRate: session.audioRate })) ? 'opus' : null;
      if (codec) {
        audio = new AudioBufferSource({ codec, quality: new Quality({ bitrate: AUDIO_BITRATE }) });
        output.addAudioTrack(audio);
        if (codec === 'opus') warnings.push('浏览器不支持 AAC 编码，音轨用了 Opus（部分老播放器可能没有声音）。');
      } else warnings.push('浏览器不能编码音频，导出的视频没有声音。');
    }
    await output.start();
    let audioDone = 0;
    const film = session.duration;
    const logo = s.outro ? await loadWordmark(host.brand?.wordmarkUrl) : null;
    const outroFrames = s.outro ? Math.round(OUTRO_SECONDS * session.fps) : 0;
    const frameCount = session.frameCount + outroFrames;
    const total = film + outroFrames / session.fps;
    /** Mix and add audio up to output second `until` (a chunk at a time, ahead of the video); silence under the end credit. */
    const audioUpTo = async (until: number) => {
      if (!audio) return;
      while (audioDone < Math.min(until, total) - 1e-9) {
        if (audioDone < film - 1e-9) {
          const len = Math.min(AUDIO_CHUNK, film - audioDone);
          await audio.add(await session.renderAudioChunk(audioDone, len));
          audioDone += len;
        } else {
          const len = Math.min(AUDIO_CHUNK, total - audioDone);
          await audio.add(new AudioBuffer({ numberOfChannels: 2, sampleRate: session.audioRate, length: Math.max(1, Math.round(len * session.audioRate)) }));
          audioDone += len;
        }
      }
    };
    let frame = first;
    for (;;) {
      check();
      await audioUpTo(frame.timestampUs / 1e6 + AUDIO_CHUNK);
      await video.add(frame.timestampUs / 1e6, frame.durationUs / 1e6);
      onProgress({ frame: frame.index + 1, frames: frameCount, done: (frame.timestampUs + frame.durationUs) / 1e6, total, scene: frame.sceneTitle, canvas: frame.canvas });
      const next = await session.next();
      if (!next) break;
      frame = next;
    }
    // the end credit, drawn on the same canvas the encoder reads
    const ctx = frame.canvas.getContext('2d')!;
    for (let i = 0; i < outroFrames; i++) {
      check();
      const t = i / session.fps;
      await audioUpTo(film + t + AUDIO_CHUNK);
      paintOutro(ctx, logo, frame.canvas.width, frame.canvas.height, t + 0.5 / session.fps, OUTRO_SECONDS);
      await video.add(film + t, 1 / session.fps);
      onProgress({ frame: session.frameCount + i + 1, frames: frameCount, done: film + t + 1 / session.fps, total, scene: '片尾', canvas: frame.canvas });
    }
    await audioUpTo(total);
    video.close();
    audio?.close();
    await output.finalize();
    output = null;
    const info = (await (await api(host, `jobs/${id}/finish`, { method: 'POST' })).json()) as { size: number; name: string };
    jobId = null;
    unfinished = null;
    return {
      id, size: info.size, name: info.name, url: `/api/plugins/${PLUGIN}/jobs/${id}/file`, width: session.width, height: session.height,
      duration: total, frames: frameCount, audio: audio !== null, warnings,
    };
  } catch (e) {
    if (output) await output.cancel().catch(() => undefined);
    if (jobId) await host.fetchPlugin(PLUGIN, `jobs/${jobId}`, { method: 'DELETE' }).catch(() => undefined);
    unfinished = null;
    throw e;
  } finally {
    session.dispose();
  }
}
