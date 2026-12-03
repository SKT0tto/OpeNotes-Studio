import fs from 'node:fs/promises';
import path from 'node:path';

const PNG = path.resolve('tests/fixtures/fake-assets/backgrounds/1.png');

/** A placeholder Cubism 2 `.moc`: only the "moc" header + version byte the importer checks (not a renderable model). */
export const FAKE_MOC = Buffer.concat([Buffer.from('moc'), Buffer.from([11]), Buffer.alloc(60)]);

/** A tiny Cubism 2 text motion: `frames` frames at 30 fps, head turned to +10 degrees. */
export const fakeMtn = (frames: number) =>
  ['# Live2D Animator Motion Data', '$fps=30', '$fadein=300', `PARAM_ANGLE_X=${Array.from({ length: frames }, () => '10').join(',')}`, `PARAM_MOUTH_OPEN_Y=${Array.from({ length: frames }, () => '0').join(',')}`].join('\n');

/**
 * A hand-made GBP-style folder: `<dir>/model.json` (Cubism 2) with a moc, one texture, physics and an expression; the motions live
 * in a shared `<number>_general` folder, as in the game's bundles. All content is synthetic.
 */
export async function writeGbpModel(root: string, dir: string, opts: { general?: string; motions?: string[] } = {}): Promise<void> {
  const d = path.join(root, dir);
  await fs.mkdir(d, { recursive: true });
  await fs.writeFile(path.join(d, 'model.moc'), FAKE_MOC);
  await fs.mkdir(path.join(d, 'textures'), { recursive: true });
  await fs.copyFile(PNG, path.join(d, 'textures', 'texture_00.png'));
  await fs.writeFile(path.join(d, 'physics.json'), '{"type":"Live2D Physics","physics_hair":[]}');
  const general = opts.general ?? path.posix.join(path.posix.dirname(dir), `${path.posix.basename(dir).slice(0, 3)}_general`);
  const motions = opts.motions ?? ['idle01', 'smile01', 'nod01'];
  const g = path.join(root, general);
  await fs.mkdir(g, { recursive: true });
  for (const [i, m] of motions.entries()) await fs.writeFile(path.join(g, `${m}.mtn`), fakeMtn(30 * (i + 1)));
  await fs.writeFile(path.join(g, 'smile01.exp.json'), '{"type":"Live2D Expression","params":[]}');
  await fs.writeFile(
    path.join(d, 'model.json'),
    JSON.stringify({
      version: 'Sample 1.0.0',
      model: 'model.moc',
      textures: ['textures/texture_00.png'],
      physics: 'physics.json',
      expressions: [{ name: 'smile01', file: `../${path.posix.basename(general)}/smile01.exp.json` }],
      // motions referenced by bare file name: the planner finds them in the package (same character's general folder first)
      motions: { motion: motions.map((m) => ({ file: `${m}.mtn` })) },
    }),
  );
}

/** A game-style folder: Unity `buildData.asset` (exported as JSON) and files with a `.bytes` suffix, no model.json. */
export async function writeGbpBuildData(root: string, dir: string, bundle: string): Promise<void> {
  const d = path.join(root, dir);
  await fs.mkdir(d, { recursive: true });
  await fs.writeFile(path.join(d, 'model.moc.bytes'), FAKE_MOC);
  await fs.copyFile(PNG, path.join(d, 'texture_00.png'));
  await fs.writeFile(path.join(d, 'model.physics.json.bytes'), '{"physics_hair":[]}');
  await fs.writeFile(path.join(d, 'idle01.mtn.bytes'), fakeMtn(60));
  await fs.writeFile(path.join(d, 'default.exp.json.bytes'), '{"params":[]}');
  await fs.writeFile(
    path.join(d, 'buildData.asset'),
    JSON.stringify({
      Base: {
        model: { bundleName: bundle, fileName: 'model.moc' },
        physics: { bundleName: bundle, fileName: 'model.physics.json' },
        textures: [{ bundleName: bundle, fileName: 'texture_00.png' }],
      },
      motions: [{ bundleName: bundle, fileName: 'idle01.mtn' }],
      expressions: [{ bundleName: bundle, fileName: 'default.exp.json' }],
    }),
  );
}
