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
  const { Section, Row } = host.ui;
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

  if (!settings) return <div className="ws"><p className="hint bad" style={{ padding: 16 }}>缺少项目参数。请从编辑器或放映页的「导出 MP4」打开。</p></div>;

  const share = progress ? progress.done / Math.max(1e-6, progress.total) : 0;
  const left = progress && share > 0.01 ? (elapsed / share) * (1 - share) : null;
  const speed = progress && elapsed > 0 ? progress.done / elapsed : null;
  const busy = phase.kind === 'running' || phase.kind === 'loading';
  const state = { loading: '准备中', running: '渲染中', done: '已完成', cancelled: '已取消', error: '失败' }[phase.kind];
  return (
    <div className="ws" data-testid="mp4x-page">
      <header className="ws-top">
        <span className="ws-title">导出 MP4{title && ` · ${title}`}</span>
        <span className="hint" style={{ marginLeft: 'auto' }}>{state}</span>
      </header>
      <div className="mp4x-mid">
        <div className="mp4x-view">
          {phase.kind === 'done'
            ? <video src={phase.result.url} controls playsInline data-testid="mp4x-video" />
            : <canvas ref={preview} width={1280} height={settings.wide ? 592 : 720} />}
          {phase.kind === 'loading' && <span className="hint">加载模型和场景…</span>}
        </div>
        <aside className="mp4x-side">
          <div className="panel-title">导出</div>
          <div className="panel-scroll">
            {busy && (
              <Section title="进度" hint={`${(share * 100).toFixed(1)}%`} testid="mp4x-status">
                <div className="mp4x-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} data-testid="mp4x-progress">
                  <div style={{ width: `${share * 100}%` }} />
                </div>
                <Row label="时间"><span className="mp4x-val">{progress ? `${clock(progress.done)} / ${clock(progress.total)}` : '—'}</span></Row>
                <Row label="帧"><span className="mp4x-val">{progress ? `${progress.frame} / ${progress.frames}` : '—'}</span></Row>
                <Row label="场景"><span>{progress?.scene || '—'}</span></Row>
                <Row label="已用"><span className="mp4x-val">{clock(elapsed)}</span></Row>
                <Row label="剩余"><span className="mp4x-val">{left !== null ? clock(left) : '—'}</span></Row>
                <Row label="速度"><span className="mp4x-val">{speed !== null ? `${speed.toFixed(2)}× 实时` : '—'}</span></Row>
              </Section>
            )}
            {phase.kind === 'done' && (
              <Section title="文件" testid="mp4x-done">
                <Row label="文件名"><span title={phase.result.name}>{phase.result.name}</span></Row>
                <Row label="尺寸"><span className="mp4x-val">{phase.result.width}×{phase.result.height} · {settings.fps} fps</span></Row>
                <Row label="时长"><span className="mp4x-val">{clock(phase.result.duration)} · {phase.result.frames} 帧</span></Row>
                <Row label="大小"><span className="mp4x-val">{mb(phase.result.size)}{phase.result.audio ? '' : ' · 无音轨'}</span></Row>
                <Row label="用时"><span className="mp4x-val">{clock(elapsed)}</span></Row>
                {phase.result.warnings.map((w) => <p key={w} className="hint warn">{w}</p>)}
              </Section>
            )}
            <Section title="设置">
              <Row label="分辨率"><span className="mp4x-val">{settings.height}p</span></Row>
              <Row label="帧率"><span className="mp4x-val">{settings.fps} 帧</span></Row>
              <Row label="画幅"><span>{settings.wide ? '宽画幅 2.16:1' : '16:9'}</span></Row>
              <Row label="HUD 图标"><span>{settings.hud ? '带上' : '不带'}</span></Row>
              <Row label="片尾"><span>{settings.outro ? 'Made by OpeNotes Studio' : '不加'}</span></Row>
              <Row label="范围"><span>{settings.sceneIds.length > 0 ? `${settings.sceneIds.length} 个场景` : '整部项目'}</span></Row>
            </Section>
            {busy && <p className="hint">请让这个标签页留在前台，切到别的标签页会变慢。</p>}
            {phase.kind === 'done' && <p className="hint">已开始下载。文件也保存在 data/plugins/mp4-export/exports/，7 天后自动清理。</p>}
            {phase.kind === 'cancelled' && <p className="hint" data-testid="mp4x-cancelled">已取消，半成品文件已删除。可以关掉这个标签页。</p>}
            {phase.kind === 'error' && <p className="hint bad" role="alert" data-testid="mp4x-error">导出失败：{phase.message}</p>}
            <div className="modal-actions">
              {busy && <button className="btn danger" onClick={() => abort.current?.abort()} data-testid="mp4x-cancel">取消导出</button>}
              {phase.kind === 'done' && <a className="btn primary" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} href={phase.result.url} download={phase.result.name} data-testid="mp4x-download">再次下载</a>}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
