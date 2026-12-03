import { describe, expect, it } from 'vitest';
import { GBP_ID_TO_KEY, characterNameOf, gbpCostumeSlug, gbpModelId, gbpPickList, isDirectorGbpOutfit, isGbpDailyCostume, isGbpModelId, matchGbpModel } from '../../shared/catalog/gbp';
import { costumeLabelZh, motionLabel } from '../../shared/catalog/labels';
import { gesturePool, mapMotionFamily } from '../../shared/timeline/motionMap';
import type { MotionEntry } from '../../shared/schema/assets';
import { suggestedRows } from '../../web/setup/GbpReview';
import type { PlanModel } from '../../web/setup/setupApi';
import { JA_NAMES, JA_NAME_KANA, NAME_PARTS, ROMAJI_ALIASES } from '../../shared/catalog/romaji';
import charactersJson from '../../shared/data/characters.json';
import bandsJson from '../../shared/data/bands.json';
import { parseCostume, splitModelId } from '../../shared/catalog/costume';

const m = (path: string, refs?: string[], legacy = true) => matchGbpModel({ path, legacy, ...(refs ? { refs } : {}) });

describe('GBP character data', () => {
  it('holds the 35 Girls Band Party characters as ordinary characters (g001-g035) in seven bands of five, with names in every script', () => {
    const chars = charactersJson.characters as Array<{ key: string; name: string; band: string; role: string; gbpId?: number }>;
    const gbp = chars.filter((c) => /^g\d{3}$/.test(c.key));
    expect(gbp).toHaveLength(35);
    expect(new Set(chars.map((c) => c.name)).size).toBe(chars.length);
    expect(chars.filter((c) => c.gbpId).map((c) => c.gbpId).sort((a, b) => a! - b!)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    for (const c of gbp) {
      expect(c.key).toBe(`g${String(c.gbpId).padStart(3, '0')}`);
      expect(NAME_PARTS[c.key]).toBeDefined();
      expect(`${NAME_PARTS[c.key]!.family}${NAME_PARTS[c.key]!.given}`).toBe(c.name);
      expect(JA_NAMES[c.key]!.full).toBe(`${JA_NAMES[c.key]!.family}${JA_NAMES[c.key]!.given}`);
      expect(JA_NAME_KANA[c.key]).toBeDefined();
      expect(ROMAJI_ALIASES[c.key]).toBe(`${NAME_PARTS[c.key]!.givenR} ${NAME_PARTS[c.key]!.familyR}`);
    }
    const bands = (bandsJson.bands as Array<{ key: string; members: string[]; provisional?: boolean; formation: Array<{ key: string }> }>).filter((b) => b.provisional);
    expect(bands.map((b) => b.key)).toEqual(['popipa', 'afterglow', 'pasupare', 'roselia', 'hhw', 'morfonica', 'ras']);
    for (const b of bands) {
      expect(b.members).toHaveLength(5);
      expect(b.formation.map((f) => f.key).sort()).toEqual([...b.members].sort());
      for (const k of b.members) expect(chars.find((c) => c.key === k)?.band).toBe(b.key);
    }
  });

  it('maps GBP numbers onto library keys: 001 is 户山香澄 (g001), 036-040 are the Our Notes MyGO!!!!! members', () => {
    expect(GBP_ID_TO_KEY.get(1)).toBe('g001');
    expect(characterNameOf('g001')).toBe('户山香澄');
    expect(characterNameOf('g016')).toBe('凑友希那');
    expect(characterNameOf('g035')).toBe('珠手知由');
    expect(GBP_ID_TO_KEY.get(36)).toBe('001');
    expect(characterNameOf('001')).toBe('高松灯');
    expect(GBP_ID_TO_KEY.get(40)).toBe('005');
    expect(gbpPickList()).toHaveLength(40);
  });

  it('builds ids the rest of the catalog understands', () => {
    expect(gbpCostumeSlug('casual-2023')).toBe('casual_2023');
    expect(gbpCostumeSlug('')).toBe('default');
    const id = gbpModelId('g001', 'school_winter-2020');
    expect(id).toBe('g001_gbp_school_winter_2020');
    expect(isGbpModelId(id)).toBe(true);
    expect(isGbpModelId('001_casual_spring_01')).toBe(false);
    expect(splitModelId(id)).toMatchObject({ characterKey: 'g001', isSub: false });
    const info = parseCostume(splitModelId(id).costume);
    expect(info).toMatchObject({ base: 'school', season: 'winter' });
    expect(info.tags).toContain('gbp');
  });
});

describe('one-click recognition (matchGbpModel)', () => {
  it('reads a GBP character number from the folder name of a Cubism 2 model', () => {
    const r = m('live2d/chara/001_casual-2023/model.json');
    expect(r).toMatchObject({ characterKey: 'g001', costume: 'casual-2023', id: 'g001_gbp_casual_2023', confidence: 'high' });
    expect(r.evidence[0]).toContain('001');
  });

  it('maps MyGO!!!!! numbers to the Our Notes characters', () => {
    expect(m('036_live_default/model.json')).toMatchObject({ characterKey: '001', id: '001_gbp_live_default', confidence: 'high' });
    expect(m('040_school_winter/model.json')).toMatchObject({ characterKey: '005', confidence: 'high' });
  });

  it('never reads the number of a Cubism 3 model as a GBP number (001 is 高松灯 there)', () => {
    expect(m('001_casual_spring_01/model3.json', undefined, false).characterKey).toBeNull();
  });

  it('recognises romaji full names in either order, and the remaining text as the outfit', () => {
    expect(m('Kasumi_Toyama_school/model.json')).toMatchObject({ characterKey: 'g001', costume: 'school', confidence: 'high' });
    expect(m('minato-yukina casual/model.json')).toMatchObject({ characterKey: 'g016', confidence: 'high' });
  });

  it('recognises Japanese and Chinese names', () => {
    expect(m('湊友希那_制服/model.json')).toMatchObject({ characterKey: 'g016', costume: '制服', confidence: 'high' });
    expect(m('仓田真白 便服/model.json')).toMatchObject({ characterKey: 'g026', confidence: 'high' });
    expect(m('市ヶ谷有咲/model.json').characterKey).toBe('g005');
    expect(m('有咲 演出服/model.json')).toMatchObject({ characterKey: 'g005', confidence: 'medium' });
  });

  it('knows stage names and nicknames', () => {
    expect(m('chu2_live/model.json').characterKey).toBe('g035');
    expect(m('michelle/model.json').characterKey).toBe('g025');
    expect(m('PAREO/model.json').characterKey).toBe('g034');
  });

  it('treats ordinary words that are also names as weak evidence', () => {
    const r = m('christmas_eve/model.json');
    expect(r.characterKey).toBe('g015');
    expect(r.confidence).toBe('low');
  });

  it('flags two different characters at the same strength', () => {
    const r = m('hina_sayo/model.json');
    expect(r.confidence).toBe('low');
    expect(r.evidence.join('')).toContain('请核对');
  });

  it('uses names found inside the model (Unity bundle names) when the folders say nothing', () => {
    const r = m('pkg/model/buildData.asset', ['live2d/chara/017_school_winter']);
    expect(r).toMatchObject({ characterKey: 'g017', costume: 'school_winter', id: 'g017_gbp_school_winter' });
  });

  it('prefers the model folder over a parent folder', () => {
    expect(m('roselia/kasumi_toyama_live/model.json').characterKey).toBe('g001');
    expect(m('kasumi_toyama/002_casual/model.json').characterKey).toBe('g002');
  });

  it('reports none when nothing is recognisable', () => {
    expect(m('model/model.json')).toMatchObject({ characterKey: null, id: null, confidence: 'none' });
  });
});

describe('everyday outfits (one-click matching and the director use only these)', () => {
  it('counts casual, school and the default stage outfit as everyday wear', () => {
    for (const c of ['casual', 'casual-2023', 'casual_summer-2023', 'casual_winter-sunglass', 'school_winter', 'school_winter_v3', 'live_default']) expect(isGbpDailyCostume(c)).toBe(true);
    for (const c of ['2018_dog', 'birthday_2021', 'arbeit', 'cafe', 'chapter0_live', 'christmas_01', '2024_furisode', '4th_general_election_r', 'live_event']) expect(isGbpDailyCostume(c)).toBe(false);
  });

  it('flags other outfits in the match, and the review table starts them as skipped (still attached to the character)', () => {
    const daily = m('gbp/001_casual-2023/model.json');
    const extra = m('gbp/001_birthday_2021/model.json');
    expect(daily).toMatchObject({ characterKey: 'g001', daily: true });
    expect(extra).toMatchObject({ characterKey: 'g001', id: 'g001_gbp_birthday_2021', daily: false });
    expect(extra.evidence.join()).toContain('不是日常装');
    const row = (src: string, match: typeof daily) => ({ src, legacy: true, match }) as unknown as PlanModel;
    const rows = suggestedRows([row('a', daily), row('b', extra)]);
    expect(rows.a).toMatchObject({ key: 'g001', skip: false });
    expect(rows.b).toMatchObject({ key: 'g001', skip: true });
  });

  it('keeps non-everyday GBP outfits away from the director, and leaves other models alone', () => {
    expect(isDirectorGbpOutfit('g001_gbp_casual_2023')).toBe(true);
    expect(isDirectorGbpOutfit('001_gbp_school_winter')).toBe(true);
    expect(isDirectorGbpOutfit('g001_gbp_birthday_2021')).toBe(false);
    expect(isDirectorGbpOutfit('001_casual_spring_01')).toBe(true);
  });

  it('labels GBP outfits in Chinese, with the redraw year', () => {
    const label = (id: string) => costumeLabelZh(parseCostume(splitModelId(id).costume), splitModelId(id).costume);
    expect(label('g001_gbp_casual_summer_2023')).toBe('便服 · 夏 · 少女乐团派对 · 2023 版');
    expect(label('g031_gbp_live_default')).toBe('演出服 · 少女乐团派对 · 默认');
  });
});

describe('GBP motions in the shared vocabulary', () => {
  const mo = (...names: string[]) => names.map((n) => ({ name: `mtn_${n}`, file: `motions/${n}.mtn`, family: n, side: null, variant: '' })) as unknown as MotionEntry[];
  const gbp = mo('idle01', 'smile01', 'angry01', 'sad01', 'shame01', 'kime01', 'mitore01', 'nf01', 'nf02', 'nnf01', 'sing01', 'sys-urafes-TE-001', 'eeto01', 'sleep01');

  it('maps emotions onto GBP gestures and never offers duplicates or system motions', () => {
    expect(gesturePool(gbp)).not.toEqual(expect.arrayContaining(['nnf01']));
    for (const f of ['nnf01', 'sing01', 'sys-urafes-TE-001', 'sleep01', 'idle01']) expect(gesturePool(gbp)).not.toContain(f);
    expect(mapMotionFamily(gbp, 'blush01', 'shy')).toBe('kime01'); // keyword table keeps the Our Notes order
    expect(mapMotionFamily(gbp, 'unknown_thing', 'shy')).toBe('shame01');
    expect(mapMotionFamily(gbp, 'nod01', 'neutral')).toBe('nf01');
    expect(mapMotionFamily(gbp, 'hmm', 'neutral')).toBe('eeto01');
    expect(motionLabel('mtn_shame01')).toBe('害羞');
    expect(motionLabel('mtn_nf01_L')).toBe('说话 左');
  });
});
