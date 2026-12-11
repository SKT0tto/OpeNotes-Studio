/**
 * The plugin's styles. Everything else is the editor's own classes (ws, ws-top, panel-title, grp / row from host.ui.Section / Row,
 * btn, hint, modal-actions, chip check), so the dialog and the export page look like the rest of the studio.
 */
export const CSS = `
.mp4x-scene-list { display: flex; flex-direction: column; max-height: 200px; overflow: auto; margin: 2px 0 4px; }
.mp4x-scene-list .row-label { font-family: var(--font-mono); }
.mp4x-scene-list .row-ctl { justify-content: space-between; }
.mp4x-scene-list .row-ctl label { display: flex; gap: 6px; align-items: center; cursor: pointer; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mp4x-val { font-family: var(--font-mono); color: var(--text-1); }
.mp4x-dim { font-family: var(--font-mono); color: var(--text-3); }
.mp4x-mid { display: flex; flex: 1; min-height: 0; }
.mp4x-view { flex: 1; min-width: 0; background: var(--bg-0); display: flex; align-items: center; justify-content: center; padding: 16px; position: relative; }
.mp4x-view canvas, .mp4x-view video { max-width: 100%; max-height: 100%; display: block; background: #000; }
.mp4x-view .hint { position: absolute; }
.mp4x-side { width: 300px; flex: none; border-left: 1px solid var(--line); background: var(--bg-2); display: flex; flex-direction: column; min-height: 0; }
.mp4x-bar { height: 4px; background: var(--bg-4); border-radius: 2px; overflow: hidden; margin: 6px 0 8px; }
.mp4x-bar > div { height: 100%; background: var(--accent); }
.mp4x-side .modal-actions { margin: 10px; }
.mp4x-side .hint { padding: 0 10px; }
.hint.bad { color: var(--bad); }
`;
