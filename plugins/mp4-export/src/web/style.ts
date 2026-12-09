/** The plugin's styles, added to the page when it activates (the studio's own classes cover the rest). */
export const CSS = `
.mp4x-form { display: flex; flex-direction: column; gap: 10px; min-width: 380px; }
.mp4x-check { display: flex; gap: 6px; align-items: center; margin: 3px 0; }
.mp4x-scenes { max-height: 220px; overflow: auto; padding: 4px 0 4px 18px; display: flex; flex-direction: column; }
.mp4x-form small, .mp4x-note { color: var(--text-2, #9aa3b5); font-size: 12px; }
.mp4x-actions { display: flex; justify-content: flex-end; gap: 8px; }
.mp4x-error { color: #ff8a8a; }
.mp4x-warn { color: #f5c26b; }
.mp4x-page { max-width: 720px; margin: 32px auto; padding: 0 16px; color: var(--text, #e8ecf4); font-size: 14px; display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
.mp4x-page h1 { font-size: 20px; margin: 0; }
.mp4x-page h1 span { font-weight: 400; }
.mp4x-sub { margin: 0; color: var(--text-2, #9aa3b5); }
.mp4x-preview { width: 640px; max-width: 100%; height: auto; background: #000; border-radius: 6px; }
.mp4x-bar { width: 640px; max-width: 100%; height: 14px; }
.mp4x-stats { margin: 0; line-height: 1.7; font-variant-numeric: tabular-nums; }
`;
