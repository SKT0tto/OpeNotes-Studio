import { describe, expect, it } from 'vitest';
import { clock, defaultSettings, fileNameFor, fromParams, toParams, videoBitrate } from '../src/settings';

describe('export settings', () => {
  it('round-trips through the page URL', () => {
    const s = { ...defaultSettings('p_1'), sceneIds: ['s1', 's3'], height: 720 as const, fps: 60 as const, wide: true, hud: true, outro: false };
    expect(fromParams(new URLSearchParams(toParams(s)))).toEqual(s);
    const d = defaultSettings('demo');
    expect(fromParams(new URLSearchParams(toParams(d)))).toEqual(d);
    expect(toParams(d)).toEqual({ project: 'demo', h: '1080', fps: '30' });
    expect(d.outro).toBe(true);
    expect(toParams(s).outro).toBe('0');
  });

  it('falls back to defaults for unknown values and needs a project', () => {
    expect(fromParams(new URLSearchParams('project=x&h=4320&fps=24'))).toMatchObject({ height: 1080, fps: 30, sceneIds: [] });
    expect(fromParams(new URLSearchParams('h=720'))).toBeNull();
  });

  it('picks a bitrate by size and rate', () => {
    expect(videoBitrate(1920, 1080, 30)).toBe(12e6);
    expect(videoBitrate(1280, 720, 30)).toBeLessThan(6e6);
    expect(videoBitrate(1920, 1080, 60)).toBeGreaterThan(12e6);
  });

  it('makes safe file names', () => {
    expect(fileNameFor('排练: A/B?')).toBe('排练 A B.mp4');
    expect(fileNameFor('  ...  ')).toBe('OpeNotes.mp4');
    expect(fileNameFor('x'.repeat(200))).toHaveLength(84);
  });

  it('formats clocks', () => {
    expect(clock(65)).toBe('1:05');
    expect(clock(3723)).toBe('1:02:03');
    expect(clock(-3)).toBe('0:00');
  });
});
