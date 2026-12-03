/**
 * Pure Cubism 2 `model.json` normalisation (GBP models), the counterpart of normalizeModel3: rewrite every reference to the
 * local layout under the model directory and give each motion its own group named after its file, so the indexer and the stage
 * treat Cubism 2 models like the rest.
 *
 * Local layout: `model.json`, `model.moc`, `textures/*.png`, `physics.json`, `pose.json`, `expressions/*.exp.json`,
 * `motions/*.mtn`. File names lose a Unity `.bytes` suffix (`idle01.mtn.bytes` -> `idle01.mtn`).
 *
 * GBP game packages may instead hold a Unity `buildData.asset` (exported as JSON) that lists the files of the model;
 * `buildDataToModelJson` turns it into a model.json first.
 */
import { refBasename, type NormalizeResult, type RefResolver } from './normalizeModel3';

const GENERIC_GROUPS = new Set(['', 'motion', 'motions']);

const dropBytes = (name: string) => name.replace(/\.bytes$/i, '');

/**
 * Studio names for Cubism 2 motions and expressions, so the director, the motion mapper and the labels treat them like every other
 * model: expressions get the `exp_` prefix (`smile01` -> `exp_smile01`), motions the `mtn_` prefix, and Girls Band Party's directed
 * variants become side variants of one family (`nf_left01` / `nf01` / `nf_right01` -> `mtn_nf01_L` / `_C` / `_R`; the facing code
 * then picks among them by their measured head angle).
 */
export function studioExpressionName(name: string): string {
  return name.startsWith('exp_') ? name : `exp_${name}`;
}
const DIRECTED = /^(.+?)_(left|right)(\d*)$/i;
export function studioMotionNames(names: readonly string[]): Map<string, string> {
  const sided = new Set<string>();
  for (const n of names) {
    const m = DIRECTED.exec(n);
    if (m) sided.add(`${m[1]}${m[3]}`.toLowerCase());
  }
  const out = new Map<string, string>();
  for (const n of names) {
    if (n.startsWith('mtn_')) out.set(n, n);
    else {
      const m = DIRECTED.exec(n);
      if (m) out.set(n, `mtn_${m[1]}${m[3]}_${m[2]!.toLowerCase() === 'left' ? 'L' : 'R'}`);
      else out.set(n, sided.has(n.toLowerCase()) ? `mtn_${n}_C` : `mtn_${n}`);
    }
  }
  return out;
}
const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

/** True when the parsed JSON looks like a Cubism 2 model.json (a `model` reference, no `FileReferences`). */
export function isModel2Json(json: unknown): boolean {
  if (typeof json !== 'object' || json === null) return false;
  const o = json as Record<string, unknown>;
  return typeof o.model === 'string' && !('FileReferences' in o);
}

export function normalizeModel2(input: unknown, resolve: RefResolver): NormalizeResult {
  const out: NormalizeResult = { json: null, files: [], counts: { textures: 0, motions: 0, expressions: 0 }, changed: false, errors: [], warnings: [] };
  if (!isModel2Json(input)) {
    out.errors.push('model.json 不是 Cubism 2 模型描述（缺少 model 字段）');
    return out;
  }
  const src = input as Record<string, unknown>;
  const used = new Map<string, string>();
  const take = (srcId: string, wanted: string): string => {
    let dest = wanted;
    for (let n = 2; used.has(dest) && used.get(dest) !== srcId; n++) {
      const dot = wanted.indexOf('.', wanted.lastIndexOf('/') + 1);
      dest = dot < 0 ? `${wanted}_${n}` : `${wanted.slice(0, dot)}_${n}${wanted.slice(dot)}`;
    }
    if (!used.has(dest)) {
      used.set(dest, srcId);
      out.files.push({ src: srcId, dest });
    }
    return dest;
  };
  const next: Record<string, unknown> = {};

  const moc = str(src.model)!;
  const mocFile = resolve(moc, 'moc');
  if (!mocFile) out.errors.push(`找不到 moc 文件：${moc}`);
  else {
    next.model = take(mocFile, 'model.moc');
    if (moc !== 'model.moc') out.changed = true;
  }

  const textures: string[] = [];
  for (const t of Array.isArray(src.textures) ? src.textures : []) {
    if (typeof t !== 'string') continue;
    const f = resolve(t, 'texture');
    if (!f) {
      out.errors.push(`找不到纹理：${t}`);
      continue;
    }
    const dest = take(f, `textures/${dropBytes(refBasename(t))}`);
    if (dest !== t) out.changed = true;
    textures.push(dest);
  }
  if (textures.length === 0 && out.errors.length === 0) out.errors.push('模型没有任何纹理');
  next.textures = textures;
  out.counts.textures = textures.length;

  for (const [field, dest] of [['physics', 'physics.json'], ['pose', 'pose.json']] as const) {
    const ref = str(src[field]);
    if (!ref) continue;
    const f = resolve(ref, 'physics');
    if (!f) out.warnings.push(`找不到${field === 'physics' ? '物理' : '姿势'}文件，已忽略：${ref}`);
    else {
      next[field] = take(f, dest);
      if (ref !== dest) out.changed = true;
    }
  }

  const exprs: Array<Record<string, unknown>> = [];
  for (const e of Array.isArray(src.expressions) ? src.expressions : []) {
    const rec = e as Record<string, unknown>;
    const file = str(rec?.file);
    if (!file) continue;
    const f = resolve(file, 'expression');
    if (!f) {
      out.warnings.push(`找不到表情文件，已忽略：${file}`);
      continue;
    }
    const base = dropBytes(refBasename(file));
    const dest = take(f, `expressions/${base}`);
    if (dest !== file) out.changed = true;
    const name = studioExpressionName(str(rec.name) ?? safeDecode(base.replace(/\.exp\.json$/i, '').replace(/\.json$/i, '')));
    if (name !== rec.name) out.changed = true;
    exprs.push({ ...rec, name, file: dest });
  }
  if (exprs.length > 0) next.expressions = exprs;
  out.counts.expressions = exprs.length;

  const collected: Array<[string, Record<string, unknown>]> = [];
  const groupNames = new Set<string>();
  const addGroup = (wanted: string) => {
    let name = wanted;
    for (let n = 2; groupNames.has(name); n++) name = `${wanted}_${n}`;
    groupNames.add(name);
    return name;
  };
  const srcMotions = (src.motions ?? {}) as Record<string, unknown>;
  for (const [group, list] of Object.entries(srcMotions)) {
    const entries = Array.isArray(list) ? (list as Array<Record<string, unknown>>) : [];
    const split = entries.length > 1 || (entries.length === 1 && GENERIC_GROUPS.has(group.toLowerCase()));
    if (entries.length > 1) out.changed = true;
    for (const m of entries) {
      const file = str(m?.file);
      if (!file) continue;
      const f = resolve(file, 'motion');
      if (!f) {
        out.warnings.push(`找不到动作文件，已忽略：${file}`);
        continue;
      }
      const base = dropBytes(refBasename(file));
      const dest = take(f, `motions/${base}`);
      if (dest !== file) out.changed = true;
      const wanted = split ? safeDecode(base.replace(/\.mtn$/i, '')) : group;
      if (split && wanted !== group) out.changed = true;
      const entry: Record<string, unknown> = { ...m, file: dest };
      delete entry.sound; // voice clips are not imported
      collected.push([addGroup(wanted), entry]);
      out.counts.motions++;
    }
  }
  const studio = studioMotionNames(collected.map(([n]) => n));
  const motions: Record<string, Array<Record<string, unknown>>> = {};
  for (const [n, entry] of collected) {
    const s = studio.get(n)!;
    if (s !== n) out.changed = true;
    motions[s] = [entry];
  }
  next.motions = motions;

  const keep = Object.fromEntries(Object.entries(src).filter(([k]) => !['model', 'textures', 'physics', 'pose', 'expressions', 'motions'].includes(k)));
  out.json = { ...keep, ...next };
  return out;
}

/** One file listed in a Unity buildData.asset: `fileName`, optionally with its bundle. */
interface BuildRef {
  fileName: string;
  bundleName: string | null;
}

/** Every `{ fileName }` object anywhere in a buildData.asset, in document order. */
function collectRefs(node: unknown, out: BuildRef[], depth = 0): void {
  if (depth > 12 || node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const n of node) collectRefs(n, out, depth + 1);
    return;
  }
  const o = node as Record<string, unknown>;
  const file = str(o.fileName) ?? str(o.FileName) ?? str(o.file_name);
  if (file) out.push({ fileName: file, bundleName: str(o.bundleName) ?? str(o.BundleName) ?? str(o.bundle_name) });
  for (const v of Object.values(o)) collectRefs(v, out, depth + 1);
}

export interface BuildDataModel {
  /** A Cubism 2 model.json built from the asset (references are file names; the resolver finds them in the package). */
  json: Record<string, unknown>;
  /** Bundle names seen (`live2d/chara/001_casual-2023`): evidence for recognising the character. */
  bundles: string[];
}

/**
 * Turn a GBP `buildData.asset` (Unity MonoBehaviour exported as JSON) into a Cubism 2 model.json. The asset's exact shape is not
 * relied on: every object with a `fileName` is collected and sorted by extension (`.moc`, `.png`, `*physics*.json`, `.exp.json`,
 * `.mtn`, each possibly with a Unity `.bytes` suffix). Returns null when no moc is listed.
 */
export function buildDataToModelJson(asset: unknown): BuildDataModel | null {
  const refs: BuildRef[] = [];
  collectRefs(asset, refs);
  const kind = (f: string) => dropBytes(f).toLowerCase();
  const moc = refs.find((r) => kind(r.fileName).endsWith('.moc'));
  if (!moc) return null;
  const textures = refs.filter((r) => /\.png$/.test(kind(r.fileName))).map((r) => r.fileName);
  const physics = refs.find((r) => /physics\.json$/.test(kind(r.fileName)));
  const pose = refs.find((r) => /pose\.json$/.test(kind(r.fileName)));
  const expressions = [...new Map(refs.filter((r) => /\.exp\.json$/.test(kind(r.fileName))).map((r) => [kind(r.fileName), r])).values()];
  const motions = [...new Map(refs.filter((r) => /\.mtn$/.test(kind(r.fileName))).map((r) => [kind(r.fileName), r])).values()];
  const json: Record<string, unknown> = {
    model: moc.fileName,
    textures: [...new Set(textures)],
    ...(physics ? { physics: physics.fileName } : {}),
    ...(pose ? { pose: pose.fileName } : {}),
    expressions: expressions.map((r) => ({ name: refBasename(kind(r.fileName)).replace(/\.exp\.json$/, ''), file: r.fileName })),
    motions: Object.fromEntries(motions.map((r) => [refBasename(kind(r.fileName)).replace(/\.mtn$/, ''), [{ file: r.fileName }]])),
  };
  const bundles = [...new Set(refs.map((r) => r.bundleName).filter((b): b is string => b !== null))];
  return { json, bundles };
}
