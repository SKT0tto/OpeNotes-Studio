import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildCatalog } from '../../server/assets/indexer';
import { applyPlan } from '../../server/assets/import/apply';
import { buildPlan } from '../../server/assets/import/plan';
import { buildDataToModelJson, isModel2Json, normalizeModel2, studioExpressionName, studioMotionNames } from '../../server/assets/import/normalizeModel2';
import { parseMotionName } from '../../shared/catalog/motionNames';
import { checkMocHeader, legacyParamId, legacyParamRange, parseMtn } from '../../shared/catalog/cubism2';
import { FAKE_MOC, fakeMtn, writeGbpBuildData, writeGbpModel } from './helpers/gbpPackage';
import { writeSitePackage } from './helpers/sitePackage';

describe('Cubism 2 helpers', () => {
  it('maps the stage parameter ids to Cubism 2 ones', () => {
    expect(legacyParamId('ParamAngleX')).toBe('PARAM_ANGLE_X');
    expect(legacyParamId('ParamBodyAngleX')).toBe('PARAM_BODY_ANGLE_X');
    expect(legacyParamId('ParamEyeBallY')).toBe('PARAM_EYE_BALL_Y');
    expect(legacyParamId('ParamMouthOpenY')).toBe('PARAM_MOUTH_OPEN_Y');
    expect(legacyParamId('ParamEyeLOpen')).toBe('PARAM_EYE_L_OPEN');
    expect(legacyParamId('PARAM_BREATH')).toBe('PARAM_BREATH');
    expect(legacyParamRange('PARAM_ANGLE_X')).toEqual({ min: -30, max: 30, default: 0 });
    expect(legacyParamRange('PARAM_UNKNOWN')).toEqual({ min: -1, max: 1, default: 0 });
  });

  it('parses .mtn text motions', () => {
    const mt = parseMtn(`${String.fromCharCode(0xfeff)}${fakeMtn(45)}\nVISIBLE:PARTS_01=1\n$unknown=x`)!;
    expect(mt).toMatchObject({ fps: 30, frames: 45, duration: 1.5, fadeIn: 300, fadeOut: null });
    expect([...mt.curves.keys()]).toEqual(['PARAM_ANGLE_X', 'PARAM_MOUTH_OPEN_Y']);
    expect(parseMtn('# nothing here')).toBeNull();
  });

  it('tells a Cubism 2 moc from a moc3 and from junk', () => {
    expect(checkMocHeader(FAKE_MOC)).toEqual({ ok: true, version: 11 });
    expect(checkMocHeader(Buffer.from('MOC3\x05')).ok).toBe(false);
    expect(checkMocHeader(Buffer.from('PNG!')).ok).toBe(false);
  });
});

describe('normalizeModel2', () => {
  const files = new Set(['a/model.moc', 'a/tex/t0.png', 'a/phys.json', 'g/idle01.mtn', 'g/smile01.mtn', 'g/sad.exp.json']);
  const resolve = (ref: string) => {
    const hit = [...files].find((f) => f.endsWith(`/${ref.split('/').pop()}`));
    return hit ?? null;
  };

  it('rewrites references to the local layout and gives every motion its own group', () => {
    const out = normalizeModel2(
      { model: 'model.moc', textures: ['tex/t0.png'], physics: 'phys.json', expressions: [{ file: '../g/sad.exp.json' }], motions: { motion: [{ file: 'idle01.mtn', sound: 'v.mp3' }, { file: 'smile01.mtn' }], missing: [{ file: 'nope.mtn' }] } },
      resolve,
    );
    expect(out.errors).toEqual([]);
    expect(out.json).toMatchObject({
      model: 'model.moc', textures: ['textures/t0.png'], physics: 'physics.json',
      expressions: [{ name: 'exp_sad', file: 'expressions/sad.exp.json' }],
      motions: { mtn_idle01: [{ file: 'motions/idle01.mtn' }], mtn_smile01: [{ file: 'motions/smile01.mtn' }] },
    });
    expect((out.json!.motions as Record<string, Array<Record<string, unknown>>>).mtn_idle01![0]!.sound).toBeUndefined();
    expect(out.counts).toEqual({ textures: 1, motions: 2, expressions: 1 });
    expect(out.warnings.some((w) => w.includes('nope.mtn'))).toBe(true);
    expect(out.changed).toBe(true);
  });

  it('rejects a model3.json and reports a missing moc', () => {
    expect(isModel2Json({ Version: 3, FileReferences: {} })).toBe(false);
    expect(normalizeModel2({ FileReferences: {} }, resolve).errors.length).toBe(1);
    expect(normalizeModel2({ model: 'x.moc', textures: ['tex/t0.png'] }, () => null).errors[0]).toContain('x.moc');
  });

  it('turns a Unity buildData.asset into a model.json, whatever its nesting', () => {
    const built = buildDataToModelJson({
      Base: { model: { bundleName: 'live2d/chara/003_casual', fileName: 'm.moc.bytes' }, textures: [{ fileName: 'texture_00.png' }], physics: { fileName: 'm.physics.json' } },
      motions: [{ fileName: 'idle01.mtn' }, { fileName: 'idle01.mtn' }],
      expressions: [{ fileName: 'default.exp.json' }],
    })!;
    expect(built.json).toEqual({
      model: 'm.moc.bytes', textures: ['texture_00.png'], physics: 'm.physics.json',
      expressions: [{ name: 'default', file: 'default.exp.json' }], motions: { idle01: [{ file: 'idle01.mtn' }] },
    });
    expect(built.bundles).toEqual(['live2d/chara/003_casual']);
    expect(buildDataToModelJson({ foo: [{ fileName: 'a.png' }] })).toBeNull();
  });
});

describe('studio names for Cubism 2 motions and expressions', () => {
  it('prefixes expressions and motions, and turns nf_left / nf / nf_right into side variants of one family', () => {
    expect(studioExpressionName('smile01')).toBe('exp_smile01');
    expect(studioExpressionName('exp_sad01')).toBe('exp_sad01');
    const m = studioMotionNames(['idle01', 'nf01', 'nf02', 'nf_left01', 'nf_right01', 'shame01', 'mtn_nod01_L']);
    expect(Object.fromEntries(m)).toEqual({
      idle01: 'mtn_idle01', nf01: 'mtn_nf01_C', nf02: 'mtn_nf02', nf_left01: 'mtn_nf01_L', nf_right01: 'mtn_nf01_R', shame01: 'mtn_shame01', mtn_nod01_L: 'mtn_nod01_L',
    });
    expect(parseMotionName('mtn_nf01_L')).toMatchObject({ family: 'nf01', side: 'L' });
  });
});

describe('GBP import (synthetic Cubism 2 fixtures)', () => {
  let tmp: string;
  let pkg: string;
  let lib: string;
  beforeEach(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ons-gbp-'));
    pkg = path.join(tmp, 'pkg');
    lib = path.join(tmp, 'lib');
    await fs.mkdir(pkg);
    await fs.mkdir(lib);
  });
  afterEach(() => fs.rm(tmp, { recursive: true, force: true }));
  const plan = (opts: { ids?: Record<string, string>; skip?: string[] } = {}) => buildPlan(pkg, 'p1', pkg, { assetRoot: lib, ...opts });

  it('recognises a batch, takes each model\'s motions from its own character\'s general folder, and imports it', async () => {
    await writeGbpModel(pkg, 'chara/001_casual-2023', { motions: ['idle01', 'smile01', 'nod01'] });
    await writeGbpModel(pkg, 'chara/016_live_default', { motions: ['idle01', 'angry01'] });
    await writeGbpModel(pkg, 'chara/036_school_winter', { motions: ['idle01'] });
    const prepared = await plan();
    const by = Object.fromEntries(prepared.plan.models.map((x) => [x.id, x]));
    expect(Object.keys(by).sort()).toEqual(['001_gbp_school_winter', 'g001_gbp_casual_2023', 'g016_gbp_live_default']);
    expect(by.g001_gbp_casual_2023).toMatchObject({ legacy: true, status: 'new', idGuessed: false, motions: 3, expressions: 1, textures: 1, mocVersion: 11 });
    expect(by.g001_gbp_casual_2023!.match).toMatchObject({ characterKey: 'g001', confidence: 'high' });
    expect(by.g016_gbp_live_default!.motions).toBe(2);
    // idle01.mtn exists in three general folders: each model got its own character's copy
    const g016 = prepared.models.get('chara/016_live_default/model.json')!;
    expect(g016.files.find((f) => f.dest === 'motions/idle01.mtn')!.src).toBe('chara/016_general/idle01.mtn');
    expect(g016.modelFile).toBe('model.json');
    // nothing in the package is mistaken for a background
    expect(prepared.plan.backgrounds).toEqual([]);

    const report = await applyPlan(prepared, lib, { overwrite: false });
    expect(report.imported.models.sort()).toEqual(['001_gbp_school_winter', 'g001_gbp_casual_2023', 'g016_gbp_live_default']);
    const written = JSON.parse(await fs.readFile(path.join(lib, 'models', 'g001_gbp_casual_2023', 'model.json'), 'utf8')) as Record<string, unknown>;
    expect(written).toMatchObject({ model: 'model.moc', textures: ['textures/texture_00.png'], physics: 'physics.json', motions: { mtn_idle01: [{ file: 'motions/idle01.mtn' }] } });

    // the indexer serves them as Cubism 2 models with motion lengths from the .mtn files, and adds the GBP characters / bands
    const cat = await buildCatalog({ assetRoot: lib });
    const e = cat.models.find((x) => x.id === 'g001_gbp_casual_2023')!;
    expect(e).toMatchObject({ legacy: true, characterKey: 'g001', url: '/assets/models/g001_gbp_casual_2023/model.json', hasPhysics: true, missingFiles: [] });
    expect(e.motions.map((x) => [x.name, x.stats?.duration])).toEqual([['mtn_idle01', 1], ['mtn_nod01', 3], ['mtn_smile01', 2]]);
    expect(e.motions[0]!.stats!.angleX).toEqual({ first: 10, mean: 10 });
    expect(e.expressions.map((x) => x.name)).toEqual(['exp_smile01']);
    expect(cat.characters.find((c) => c.key === 'g001')).toMatchObject({ name: '户山香澄', bandName: "Poppin'Party", role: 'Vo.&Gt.' });
    expect(cat.characters.find((c) => c.key === 'g016')).toMatchObject({ name: '凑友希那', bandName: 'Roselia' });
    // MyGO in GBP clothes is the Our Notes character
    expect(cat.characters.find((c) => c.key === '001')).toMatchObject({ name: '高松灯', modelIds: ['001_gbp_school_winter'] });
    expect(cat.bands.map((b) => b.key)).toEqual(['mygo', 'popipa', 'roselia']);
    expect(cat.bands.find((b) => b.key === 'popipa')!.formation[0]).toEqual({ key: 'g001', x: 0, depth: 0 });
    expect(cat.warnings).toEqual([]);
  });

  it('leaves non-everyday outfits out of the first analysis; the review can bring them back (they keep their character)', async () => {
    await writeGbpModel(pkg, 'gbp/001_casual-2023', { motions: ['idle01'] });
    await writeGbpModel(pkg, 'gbp/001_birthday_2021', { motions: ['idle01'] });
    const first = await plan();
    const by = (p: typeof first, src: string) => p.plan.models.find((x) => x.src === src)!;
    expect(by(first, 'gbp/001_casual-2023/model.json')).toMatchObject({ id: 'g001_gbp_casual_2023', status: 'new' });
    expect(by(first, 'gbp/001_birthday_2021/model.json')).toMatchObject({ id: 'g001_gbp_birthday_2021', status: 'skipped', match: { characterKey: 'g001', daily: false } });
    const manual = await plan({ skip: [] });
    expect(by(manual, 'gbp/001_birthday_2021/model.json')).toMatchObject({ id: 'g001_gbp_birthday_2021', status: 'new' });
    await applyPlan(manual, lib, { overwrite: false });
    const cat = await buildCatalog({ assetRoot: lib });
    expect(cat.characters.find((c) => c.key === 'g001')!.modelIds.sort()).toEqual(['g001_gbp_birthday_2021', 'g001_gbp_casual_2023']);
  });

  it('applies the reviewed ids and skips rows the user left out', async () => {
    await writeGbpModel(pkg, 'mystery_a', { general: 'mystery_general' });
    await writeGbpModel(pkg, 'chara/002_casual', {});
    let prepared = await plan();
    const mystery = prepared.plan.models.find((x) => x.src === 'mystery_a/model.json')!;
    expect(mystery.match).toMatchObject({ characterKey: null, confidence: 'none' });
    expect(mystery.idGuessed).toBe(true);

    prepared = await plan({ ids: { 'mystery_a/model.json': 'g020_gbp_school' }, skip: ['chara/002_casual/model.json'] });
    expect(prepared.plan.models.find((x) => x.src === 'mystery_a/model.json')).toMatchObject({ id: 'g020_gbp_school', status: 'new' });
    expect(prepared.plan.models.find((x) => x.src === 'chara/002_casual/model.json')!.status).toBe('skipped');
    const report = await applyPlan(prepared, lib, { overwrite: false });
    expect(report.imported.models).toEqual(['g020_gbp_school']);
    expect(report.skipped.find((s) => s.id === 'g002_gbp_casual')?.reason).toContain('跳过');
  });

  it('imports a game-style folder (buildData.asset + .bytes files) and drops the .bytes suffix', async () => {
    await writeGbpBuildData(pkg, 'rip/whatever', 'live2d/chara/031_live_event');
    const prepared = await plan({ skip: [] }); // an event outfit: imported by hand
    const pm = prepared.plan.models[0]!;
    expect(pm).toMatchObject({ id: 'g031_gbp_live_event', legacy: true, status: 'new', motions: 1, expressions: 1, textures: 1, normalized: true });
    await applyPlan(prepared, lib, { overwrite: false });
    const files = (await fs.readdir(path.join(lib, 'models', 'g031_gbp_live_event'), { recursive: true })).map((f) => f.replace(/\\/g, '/')).sort();
    expect(files).toEqual(['expressions', 'expressions/default.exp.json', 'model.json', 'model.moc', 'motions', 'motions/idle01.mtn', 'physics.json', 'textures', 'textures/texture_00.png']);
    const cat = await buildCatalog({ assetRoot: lib });
    expect(cat.models[0]).toMatchObject({ id: 'g031_gbp_live_event', legacy: true });
    expect(cat.models[0]!.motions[0]!.stats!.duration).toBe(2);
  });

  it('rejects a model.json whose moc is not a Cubism 2 moc, and leaves Cubism 3 packages as they were', async () => {
    await writeGbpModel(pkg, 'chara/005_casual');
    await fs.writeFile(path.join(pkg, 'chara', '005_casual', 'model.moc'), Buffer.from('MOC3\x05xxxxxxxx'));
    await writeSitePackage(pkg, '001_casual_spring_01', 2);
    const prepared = await plan();
    expect(prepared.plan.models.find((x) => x.legacy)).toMatchObject({ status: 'error' });
    expect(prepared.plan.models.find((x) => !x.legacy)).toMatchObject({ id: '001_casual_spring_01', status: 'new', match: null, mocVersion: 5 });
  });

  it('offers only the bands whose members are in the library', async () => {
    await writeSitePackage(pkg, '001_casual_spring_01', 2);
    await applyPlan(await plan(), lib, { overwrite: false });
    const cat = await buildCatalog({ assetRoot: lib });
    expect(cat.bands.map((b) => b.key)).toEqual(['mygo']);
    expect(cat.models[0]!.legacy).toBeUndefined();
  });
});
