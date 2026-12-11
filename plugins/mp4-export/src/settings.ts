/** Export settings: defaults, the export page's URL parameters, bitrates, file names. Pure (shared by the browser and the server side). */

export const HEIGHTS = [1080, 720] as const;
export const FPS = [30, 60] as const;

export interface ExportSettings {
  projectId: string;
  /** Scenes to export; empty = the whole project. */
  sceneIds: string[];
  height: (typeof HEIGHTS)[number];
  fps: (typeof FPS)[number];
  wide: boolean;
  hud: boolean;
  /** A short credit at the end: the OpeNotes Studio logo on black. */
  outro: boolean;
}

/** Length of the end credit, seconds. */
export const OUTRO_SECONDS = 3;

export const defaultSettings = (projectId: string): ExportSettings => ({ projectId, sceneIds: [], height: 1080, fps: 30, wide: false, hud: false, outro: true });

/** URL parameters of the export page. */
export function toParams(s: ExportSettings): Record<string, string> {
  const p: Record<string, string> = { project: s.projectId, h: String(s.height), fps: String(s.fps) };
  if (s.sceneIds.length > 0) p.scenes = s.sceneIds.join(',');
  if (s.wide) p.wide = '1';
  if (s.hud) p.hud = '1';
  if (!s.outro) p.outro = '0';
  return p;
}

/** The settings in the export page's URL; null without a project. Unknown sizes / rates fall back to the defaults. */
export function fromParams(q: URLSearchParams): ExportSettings | null {
  const projectId = q.get('project');
  if (!projectId) return null;
  const d = defaultSettings(projectId);
  const h = Number(q.get('h'));
  const fps = Number(q.get('fps'));
  return {
    projectId,
    sceneIds: (q.get('scenes') ?? '').split(',').map((x) => x.trim()).filter(Boolean),
    height: (HEIGHTS as readonly number[]).includes(h) ? (h as ExportSettings['height']) : d.height,
    fps: (FPS as readonly number[]).includes(fps) ? (fps as ExportSettings['fps']) : d.fps,
    wide: q.get('wide') === '1',
    hud: q.get('hud') === '1',
    outro: q.get('outro') !== '0',
  };
}

/** Video bitrate (bits / s): about 12 Mbps at 1080p30, scaled by pixels and (less than linearly) by frame rate. */
export function videoBitrate(width: number, height: number, fps: number): number {
  const base = 12e6 * ((width * height) / (1920 * 1080));
  return Math.round(base * (fps > 30 ? 1.35 : 1));
}

export const AUDIO_BITRATE = 192_000;

/** A safe download name: the project title without characters Windows / browsers refuse, plus `.mp4`. */
export function fileNameFor(title: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are exactly what a file name must not contain
  const clean = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  return `${clean.slice(0, 80) || 'OpeNotes'}.mp4`;
}

/** "1:05" / "1:02:03" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
