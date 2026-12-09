/** `/plugin/mp4-export/export?project=…`: runs one export in a tab of its own: preview, progress, time left, cancel, download. */
import { useEffect, useRef, useState } from 'react';
import { clock, fromParams } from '../settings';
import { ExportCancelled, runExport, type ExportResult, type Progress } from './encode';
import { getHost } from './host';

type Phase = { kind: 'loading' } | { kind: 'running' } | { kind: 'done'; result: ExportResult } | { kind: 'cancelled' } | { kind: 'error'; message: string };

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

/**
 * One export per page load. Not tied to the effect's cleanup: React's development double mount would otherwise start a second renderer
 * (a second model set on the same Cubism heap) before the first one noticed it was cancelled. Closing the tab ends everything anyway.
 */
let launched = false;

export function ExportPage({ params }: { params: URLSearchParams }) {
  const host = getHost();
  const settings = fromParams(params);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [progress, setProgress] = useState<Progress | null>(null);
  const [title, setTitle] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const started = useRef(0);
  const lastPaint = useRef(0);

  useEffect(() => {
    if (!settings || launched) return;
    launched = true;
    const ac = new AbortController();
    abort.current = ac;
    (async () => {
      const project = await host.loadProject(settings.projectId);
      setTitle(project.title);
      document.title = `导出 · ${project.title}`;
      started.current = performance.now();
      setPhase({ kind: 'running' });
      const result = await runExport(host, settings, project.title, (p) => {
        // the page re-renders a few times a second; the preview copies the frame at the same pace
        const now = performance.now();
        if (now - lastPaint.current < 250 && p.frame < p.frames) return;
        lastPaint.current = now;
        setProgress({ ...p, canvas: null });
        setElapsed((now - started.current) / 1000);
        const c = preview.current;
        if (c && p.canvas) c.getContext('2d')!.drawImage(p.canvas, 0, 0, c.width, c.height);
      }, ac.signal);
      setElapsed((performance.now() - started.current) / 1000);
      setPhase({ kind: 'done', result });
      // start the download once; the button stays for another copy
      const a = document.createElement('a');
      a.href = result.url;
      a.download = result.name;
      a.click();
    })().catch((e: unknown) => {
      if (e instanceof ExportCancelled) setPhase({ kind: 'cancelled' });
      else {
        console.error('[mp4-export]', e);
        setPhase({ kind: 'error', message: (e as Error).message ?? String(e) });
      }
    });
    // one export per page load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // closing the tab mid-way: ask first
  useEffect(() => {
    if (phase.kind !== 'running' && phase.kind !== 'loading') return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [phase.kind]);

  if (!settings) return <div className="mp4x-page"><p className="mp4x-error">缺少项目参数。请从编辑器或放映页的「导出 MP4」打开。</p></div>;

  const share = progress ? progress.done / Math.max(1e-6, progress.total) : 0;
  const left = progress && share > 0.01 ? (elapsed / share) * (1 - share) : null;
  const speed = progress && elapsed > 0 ? progress.done / elapsed : null;
  return (
    <div className="mp4x-page" data-testid="mp4x-page">
      <h1>导出 MP4{title && <span> · {title}</span>}</h1>
      <p className="mp4x-sub">
        {settings.height}p · {settings.fps} 帧 · {settings.wide ? '宽画幅 2.16:1' : '16:9'}{settings.hud ? ' · 带 HUD 图标' : ''} · {settings.sceneIds.length > 0 ? `${settings.sceneIds.length} 个场景` : '整部项目'}
      </p>
      <canvas ref={preview} className="mp4x-preview" width={640} height={settings.wide ? 296 : 360} />
      {phase.kind === 'loading' && <p data-testid="mp4x-status">加载模型和场景…</p>}
      {(phase.kind === 'running' || phase.kind === 'loading') && (
        <>
          <progress className="mp4x-bar" max={1} value={share} data-testid="mp4x-progress" />
          {progress && (
            <p className="mp4x-stats" data-testid="mp4x-status">
              {(share * 100).toFixed(1)}% · {clock(progress.done)} / {clock(progress.total)} · 第 {progress.frame} / {progress.frames} 帧
              {progress.scene && ` · ${progress.scene}`}<br />
              已用 {clock(elapsed)}{left !== null && ` · 预计还要 ${clock(left)}`}{speed !== null && ` · ${speed.toFixed(2)}× 实时`}
            </p>
          )}
          <p className="mp4x-note">请让这个标签页留在前台；切到别的标签页会变慢。</p>
          <button className="btn" onClick={() => abort.current?.abort()} data-testid="mp4x-cancel">取消导出</button>
        </>
      )}
      {phase.kind === 'done' && (
        <div data-testid="mp4x-done">
          <p>完成：{phase.result.name}（{phase.result.width}×{phase.result.height}，{clock(phase.result.duration)}，{phase.result.frames} 帧，{mb(phase.result.size)}{phase.result.audio ? '' : '，无音轨'}），用时 {clock(elapsed)}。</p>
          {phase.result.warnings.map((w) => <p key={w} className="mp4x-warn">{w}</p>)}
          <a className="btn primary" href={phase.result.url} download={phase.result.name} data-testid="mp4x-download">下载 MP4</a>
          <p className="mp4x-note">文件也保存在软件目录的 data/plugins/mp4-export/exports/ 里，7 天后自动清理。</p>
        </div>
      )}
      {phase.kind === 'cancelled' && <p data-testid="mp4x-cancelled">已取消，半成品文件已删除。可以关掉这个标签页。</p>}
      {phase.kind === 'error' && <p className="mp4x-error" role="alert" data-testid="mp4x-error">导出失败：{phase.message}</p>}
    </div>
  );
}
