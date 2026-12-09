/** Export settings: range (all / chosen scenes), resolution, frame rate, frame shape, HUD marks. Opens the export page in a new tab. */
import { useEffect, useState } from 'react';
import type { Project } from '../../../../shared/schema/project';
import { FPS, HEIGHTS, defaultSettings, toParams, type ExportSettings } from '../settings';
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
    };
  } catch {
    return d;
  }
}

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

  const scenes = project?.scenes ?? [];
  const chosen = all ? [] : scenes.filter((sc) => picked.has(sc.id)).map((sc) => sc.id);
  const canStart = !!project && scenes.length > 0 && (all || chosen.length > 0);

  const start = () => {
    const settings = { ...s, projectId, sceneIds: chosen };
    localStorage.setItem(PREFS, JSON.stringify({ height: s.height, fps: s.fps, wide: s.wide, hud: s.hud }));
    window.open(host.pageUrl('export', toParams(settings)), '_blank');
    onClose();
  };

  return (
    <Modal title="导出 MP4" onClose={onClose} testid="mp4-export-dialog">
      <div className="mp4x-form">
        {error && <p className="mp4x-error" role="alert">读取项目失败：{error}</p>}
        <Section title="范围">
          <label className="mp4x-check"><input type="radio" checked={all} onChange={() => setAll(true)} data-testid="mp4x-all" />整部项目（{scenes.length} 个场景）</label>
          <label className="mp4x-check"><input type="radio" checked={!all} onChange={() => setAll(false)} data-testid="mp4x-some" />选中的场景</label>
          {!all && (
            <div className="mp4x-scenes">
              {scenes.map((sc, i) => (
                <label key={sc.id} className="mp4x-check">
                  <input type="checkbox" checked={picked.has(sc.id)} data-testid={`mp4x-scene-${sc.id}`}
                    onChange={(e) => setPicked((p) => {
                      const n = new Set(p);
                      if (e.target.checked) n.add(sc.id);
                      else n.delete(sc.id);
                      return n;
                    })} />
                  {String(i + 1).padStart(2, '0')} {sc.title}
                </label>
              ))}
              <small>不相邻的场景会按顺序接在一起；相邻的场景之间保留转场。</small>
            </div>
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
          <label className="mp4x-check"><input type="checkbox" checked={s.hud} onChange={(e) => setS({ ...s, hud: e.target.checked })} data-testid="mp4x-hud" />带上 HUD 图标（菜单按钮、自动播放图标）</label>
          <small>对白框、地点条、转场和特效始终和放映页一样画进视频；BGM、音效和配音混进音轨。</small>
        </Section>
        <p className="mp4x-note">导出在新标签页里进行，用的是已保存的项目。导出时请让那个标签页留在前台。</p>
        <div className="mp4x-actions">
          <button className="btn" onClick={onClose}>取消</button>
          <button className="btn primary" disabled={!canStart} onClick={start} data-testid="mp4x-start">开始导出</button>
        </div>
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
