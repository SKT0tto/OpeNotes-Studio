/** Export settings: range (all / chosen scenes), resolution, frame rate, frame shape, HUD marks. Opens the export page in a new tab. */
import { useEffect, useMemo, useState } from 'react';
import { outputSize } from '../../../../shared/export/plan';
import type { Project } from '../../../../shared/schema/project';
import { sceneTimes } from '../../../../shared/timeline/time';
import { AUDIO_BITRATE, FPS, HEIGHTS, OUTRO_SECONDS, clock, defaultSettings, toParams, videoBitrate, type ExportSettings } from '../settings';
import { getHost } from './host';

const PREFS = 'mp4-export:prefs';

function loadPrefs(projectId: string): ExportSettings {
  const d = defaultSettings(projectId);
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) ?? '{}') as Partial<ExportSettings>;
    return {
      ...d,
      height: (HEIGHTS as readonly number[]).includes(p.height ?? 0) ? p.height! : d.height,
      fps: (FPS as readonly number[]).includes(p.fps ?? 0) ? p.fps! : d.fps,
      wide: p.wide === true,
      hud: p.hud === true,
      outro: p.outro !== false,
    };
  } catch {
    return d;
  }
}

const sizeText = (bytes: number) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`);

export function ExportDialog({ onClose, projectId, project: given }: { onClose(): void; projectId: string; project?: Project | null }) {
  const host = getHost();
  const { Modal, Section, Row } = host.ui;
  const [project, setProject] = useState<Project | null>(given ?? null);
  const [error, setError] = useState<string | null>(null);
  const [s, setS] = useState<ExportSettings>(() => loadPrefs(projectId));
  const [all, setAll] = useState(true);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (given) return;
    host.loadProject(projectId).then(setProject, (e: Error) => setError(e.message));
  }, [host, projectId, given]);

  const scenes = useMemo(() => project?.scenes ?? [], [project]);
  // scene lengths for the list and the estimate (the same timing the compiler uses)
  const lengths = useMemo(() => {
    if (!project) return [];
    try {
      return sceneTimes(project).map((t) => t.end - t.start);
    } catch {
      return [];
    }
  }, [project]);
  const chosen = all ? [] : scenes.filter((sc) => picked.has(sc.id)).map((sc) => sc.id);
  const canStart = !!project && scenes.length > 0 && (all || chosen.length > 0);

  const seconds = scenes.reduce((sum, sc, i) => sum + (all || picked.has(sc.id) ? (lengths[i] ?? 0) : 0), 0) + (s.outro && (all || chosen.length > 0) ? OUTRO_SECONDS : 0);
  const out = outputSize(s.height, s.wide);
  const bytes = (seconds * (videoBitrate(out.width, out.height, s.fps) + AUDIO_BITRATE)) / 8;

  const start = () => {
    const settings = { ...s, projectId, sceneIds: chosen };
    localStorage.setItem(PREFS, JSON.stringify({ height: s.height, fps: s.fps, wide: s.wide, hud: s.hud, outro: s.outro }));
    window.open(host.pageUrl('export', toParams(settings)), '_blank');
    onClose();
  };

  const toggle = (id: string, on: boolean) => setPicked((p) => {
    const n = new Set(p);
    if (on) n.add(id);
    else n.delete(id);
    return n;
  });

  return (
    <Modal title="导出 MP4" onClose={onClose} testid="mp4-export-dialog">
      {error && <p className="hint bad" role="alert">读取项目失败：{error}</p>}
      <Section title="范围" hint={`${scenes.length} 个场景`}>
        <Row label="导出">
          <select value={all ? 'all' : 'some'} onChange={(e) => setAll(e.target.value === 'all')} data-testid="mp4x-range">
            <option value="all">整部项目</option>
            <option value="some">选中的场景</option>
          </select>
        </Row>
        {!all && (
          <>
            <div className="mp4x-scene-list">
              {scenes.map((sc, i) => (
                <div key={sc.id} className="row">
                  <span className="row-label">{String(i + 1).padStart(2, '0')}</span>
                  <span className="row-ctl">
                    <label title={sc.title}>
                      <input type="checkbox" checked={picked.has(sc.id)} data-testid={`mp4x-scene-${sc.id}`} onChange={(e) => toggle(sc.id, e.target.checked)} />
                      {sc.title}
                    </label>
                    <span className="mp4x-dim">{lengths[i] !== undefined ? clock(lengths[i]) : ''}</span>
                  </span>
                </div>
              ))}
            </div>
            <p className="hint">相邻的场景之间保留转场；不相邻的按顺序接起来，每段开头从黑场淡入。</p>
          </>
        )}
      </Section>
      <Section title="画面">
        <Row label="分辨率">
          <select value={s.height} onChange={(e) => setS({ ...s, height: Number(e.target.value) as ExportSettings['height'] })} data-testid="mp4x-height">
            <option value={1080}>1080p</option>
            <option value={720}>720p（更快）</option>
          </select>
        </Row>
        <Row label="帧率">
          <select value={s.fps} onChange={(e) => setS({ ...s, fps: Number(e.target.value) as ExportSettings['fps'] })} data-testid="mp4x-fps">
            <option value={30}>30 帧</option>
            <option value={60}>60 帧</option>
          </select>
        </Row>
        <Row label="画幅">
          <select value={s.wide ? 'wide' : 'std'} onChange={(e) => setS({ ...s, wide: e.target.value === 'wide' })} data-testid="mp4x-aspect">
            <option value="std">16:9</option>
            <option value="wide">宽画幅 2.16:1</option>
          </select>
        </Row>
        <Row label="HUD 图标">
          <label className="chip check"><input type="checkbox" checked={s.hud} onChange={(e) => setS({ ...s, hud: e.target.checked })} data-testid="mp4x-hud" />菜单按钮、自动播放图标</label>
        </Row>
        <Row label="片尾">
          <label className="chip check"><input type="checkbox" checked={s.outro} onChange={(e) => setS({ ...s, outro: e.target.checked })} data-testid="mp4x-outro" />结尾 {OUTRO_SECONDS} 秒显示 Made by OpeNotes Studio</label>
        </Row>
        <p className="hint">对白框、地点条、转场和特效与放映页一致；BGM、音效和配音混进音轨。</p>
      </Section>
      <Section title="输出" testid="mp4x-summary">
        <Row label="尺寸"><span className="mp4x-val">{out.width}×{out.height} · {s.fps} fps</span></Row>
        <Row label="时长"><span className="mp4x-val">{clock(seconds)}</span></Row>
        <Row label="文件大小"><span className="mp4x-val">约 {sizeText(bytes)}</span></Row>
        <Row label="编码"><span className="mp4x-val">H.264 · AAC</span></Row>
      </Section>
      <p className="hint">导出在新标签页里进行，用的是已保存的项目；导出时请让那个标签页留在前台。</p>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>取消</button>
        <button className="btn primary" disabled={!canStart} onClick={start} data-testid="mp4x-start">开始导出</button>
      </div>
    </Modal>
  );
}

/** Editor top bar: the project that is open. */
export function EditorExportDialog({ onClose }: { onClose(): void }) {
  const { project } = getHost().useStudio();
  if (!project) return null;
  return <ExportDialog onClose={onClose} projectId={project.id} />;
}
