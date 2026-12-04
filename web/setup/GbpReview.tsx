/**
 * Review table for Girls Band Party (Cubism 2) models in an import: "一键匹配" fills every row with the recognised character and
 * outfit, the user corrects or skips rows, and "确认匹配" re-plans the import with those ids. Nothing is written before the import.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { gbpModelId, gbpPickList } from '@shared/catalog/gbp';
import { acceptCoreLicense, fetchLegacyCore, getLegacyCore, uploadLegacyCore, type ImportPlan, type LegacyCoreState, type PlanModel } from './setupApi';

export interface ReviewRow {
  key: string;
  costume: string;
  skip: boolean;
}

const CONF: Record<string, string> = { high: '确定', medium: '较可能', low: '存疑', none: '未识别' };

/** Rows filled from the planner's recognition (the "一键匹配" result): everyday outfits are imported, other outfits start as skipped. */
export function suggestedRows(models: readonly PlanModel[]): Record<string, ReviewRow> {
  const out: Record<string, ReviewRow> = {};
  for (const m of models) {
    if (!m.legacy) continue;
    out[m.src] = { key: m.match?.characterKey ?? '', costume: m.match?.costume ?? '', skip: m.match?.characterKey ? m.match.daily === false : false };
  }
  return out;
}

/** Ids and skipped paths the review produces (rows without a character keep the planner's id). */
export function reviewToRequest(rows: Record<string, ReviewRow>): { ids: Record<string, string>; skip: string[] } {
  const ids: Record<string, string> = {};
  const skip: string[] = [];
  for (const [src, r] of Object.entries(rows)) {
    if (r.skip) skip.push(src);
    else if (r.key) ids[src] = gbpModelId(r.key, r.costume);
  }
  return { ids, skip };
}

export function GbpReview({ plan, busy, onConfirm }: { plan: ImportPlan; busy: boolean; onConfirm: (ids: Record<string, string>, skip: string[]) => void }) {
  const legacyModels = useMemo(() => plan.models.filter((m) => m.legacy), [plan]);
  const picks = useMemo(() => gbpPickList(), []);
  // only the user's edits are state; every row starts from the planner's suggestion (edits survive a re-plan)
  const [edits, setEdits] = useState<Record<string, ReviewRow>>({});
  const rows = useMemo(() => {
    const out = suggestedRows(plan.models);
    for (const [src, r] of Object.entries(edits)) if (out[src]) out[src] = r;
    return out;
  }, [plan, edits]);
  const [core, setCore] = useState<LegacyCoreState | null>(null);
  const [coreMsg, setCoreMsg] = useState<string | null>(null);
  /** Licence ticked here (the same Live2D licence as the Cubism Core step; recorded when the file is saved). */
  const [agree, setAgree] = useState(false);
  const [fetching, setFetching] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    getLegacyCore().then(setCore, () => {});
  }, []);
  if (legacyModels.length === 0) return null;

  const withLicense = () => (core?.licenseAccepted ? Promise.resolve() : acceptCoreLicense().then(() => undefined));
  const oneClick = () => {
    setFetching(true);
    setCoreMsg('正在下载 live2d.min.js…');
    withLicense()
      .then(() => fetchLegacyCore())
      .then((s) => { setCore(s); setCoreMsg('已下载并核对，保存到 vendor/live2d.min.js'); }, (err: Error) => setCoreMsg(err.message))
      .finally(() => setFetching(false));
  };
  const set = (src: string, patch: Partial<ReviewRow>) => setEdits((e) => ({ ...e, [src]: { ...rows[src]!, ...patch } }));
  const counts = legacyModels.reduce((n, m) => ({ ...n, [m.match?.confidence ?? 'none']: (n[m.match?.confidence ?? 'none'] ?? 0) + 1 }), {} as Record<string, number>);
  const byBand = new Map<string, Array<{ key: string; name: string }>>();
  for (const p of picks) byBand.set(p.band, [...(byBand.get(p.band) ?? []), p]);

  return (
    <section className="gbp-review" data-testid="gbp-review">
      <h4>少女乐团派对（GBP）模型核对 <span className="hint">{legacyModels.length} 个 Cubism 2 模型</span></h4>
      <p className="hint">
        按目录名、文件名、模型内的文件名和角色名（罗马音 / 日文 / 中文）认出角色和服装。确定 {counts.high ?? 0} · 较可能 {counts.medium ?? 0} · 存疑 {counts.low ?? 0} · 未识别 {counts.none ?? 0}。
        可改角色和服装，或跳过某一行；点「确认匹配」后重新分析，再点下方「导入」才会写入素材库。
      </p>
      {core && !core.installed && (
        <div className="bad" data-testid="legacy-core-missing">
          <p>
            GBP 模型是 Cubism 2 格式，舞台显示需要 Cubism 2 运行库 <code>live2d.min.js</code>。Live2D 官方已不再提供下载，本程序也不内置它。
            「一键获取」会从第三方镜像（<a href={core.mirrorUrl} target="_blank" rel="noreferrer noopener">jsDelivr · dylanNew/live2d</a>）下载，并核对和审核过的版本逐字节一致，不一致就拒绝；也可以选择你自己持有的文件。两种方式都只存到本机 vendor/ 目录。没有它也可以先导入，装好后模型才能上台。
          </p>
          <div className="row-actions">
            {!core.licenseAccepted && (
              <label className="check" data-testid="legacy-core-agree">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                <span>我已阅读并同意 <a href={core.licenseUrl} target="_blank" rel="noreferrer noopener">Live2D 专有软件许可协议</a></span>
              </label>
            )}
            <button className="btn primary" disabled={(!core.licenseAccepted && !agree) || fetching} onClick={oneClick} data-testid="legacy-core-fetch">{fetching ? '下载中…' : '一键获取'}</button>
            <button className="btn" disabled={(!core.licenseAccepted && !agree) || fetching} onClick={() => file.current?.click()} data-testid="legacy-core-pick">选择 live2d.min.js…</button>
            <input
              ref={file}
              type="file"
              accept=".js"
              hidden
              data-testid="legacy-core-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                withLicense()
                  .then(() => uploadLegacyCore(f))
                  .then((s) => { setCore(s); setCoreMsg('已保存到 vendor/live2d.min.js'); }, (err: Error) => setCoreMsg(err.message));
              }}
            />
          </div>
        </div>
      )}
      {core?.installed && <p className="ok hint" data-testid="legacy-core-ok">Cubism 2 运行库已就绪（vendor/live2d.min.js）。</p>}
      {coreMsg && <p className="hint" data-testid="legacy-core-msg">{coreMsg}</p>}
      <div className="gbp-scroll">
      <table className="tbl" data-testid="gbp-review-table">
        <colgroup><col className="src" /><col className="chr" /><col className="cos" /><col className="id" /><col className="conf" /><col className="ev" /><col className="skip" /></colgroup>
        <thead><tr><th>来源</th><th>角色</th><th>服装</th><th>导入为</th><th>识别</th><th>依据</th><th>跳过</th></tr></thead>
        <tbody>
          {legacyModels.map((m) => {
            const r = rows[m.src] ?? { key: '', costume: '', skip: false };
            const conf = m.match?.confidence ?? 'none';
            return (
              <tr key={m.src} className={r.skip ? 'skipped' : conf} data-testid="gbp-row">
                <td className="hint" title={m.src}>{m.src.split('/').slice(-2).join('/')}</td>
                <td>
                  <select value={r.key} disabled={r.skip} onChange={(e) => set(m.src, { key: e.target.value })} aria-label={`角色 ${m.src}`} data-testid="gbp-char">
                    <option value="">（未识别：保持 {m.id}）</option>
                    {[...byBand].map(([band, list]) => (
                      <optgroup key={band} label={band}>{list.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</optgroup>
                    ))}
                  </select>
                </td>
                <td><input className="text" value={r.costume} disabled={r.skip || !r.key} placeholder="default" onChange={(e) => set(m.src, { costume: e.target.value })} aria-label={`服装 ${m.src}`} data-testid="gbp-costume" /></td>
                <td><code data-testid="gbp-id">{r.skip ? '—' : r.key ? gbpModelId(r.key, r.costume) : m.id}</code></td>
                <td className={`conf-${conf}`}>{CONF[conf]}</td>
                <td className="hint">{m.match?.evidence.join('；')}</td>
                <td><input type="checkbox" checked={r.skip} onChange={(e) => set(m.src, { skip: e.target.checked })} aria-label={`跳过 ${m.src}`} data-testid="gbp-skip" /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
      <div className="row-actions">
        <button className="btn" disabled={busy} onClick={() => setEdits({})} data-testid="gbp-auto">一键匹配</button>
        <button className="btn primary" disabled={busy} onClick={() => { const q = reviewToRequest(rows); onConfirm(q.ids, q.skip); }} data-testid="gbp-confirm">确认匹配并重新分析</button>
      </div>
    </section>
  );
}
