/**
 * BanG Dream! Girls Band Party (GBP) models: "one-click" recognition of which character / outfit a model folder holds, and the
 * model ids they are imported under. Pure functions only (no files): the import planner feeds in the paths and reference names it
 * found, the review table shows the result, the user confirms.
 *
 * The characters are the studio's own (`shared/data/characters.json`): every character GBP has carries its `gbpId` (GBP numbers its
 * characters 001 户山香澄 .. 040 椎名立希). The GBP-only ones use keys g001..g035; the MyGO!!!!! members (GBP 036-040) are 001-005.
 * Names in other scripts (romaji, Japanese) come from `romaji.ts`, the same table search and the voice plugin use.
 */
import charactersData from '../data/characters.json';
import bandsData from '../data/bands.json';
import { JA_NAMES, KANJI_TO_SIMPLIFIED, NAME_PARTS } from './romaji';

interface CharRow { key: string; name: string; band: string; role: string; gbpId?: number; aliases?: string[] }
const CHARS = charactersData.characters as CharRow[];
const BY_KEY = new Map(CHARS.map((c) => [c.key, c]));

/** GBP character number -> character key (g001.., or 001-005 for MyGO!!!!!). */
export const GBP_ID_TO_KEY: ReadonlyMap<number, string> = new Map(CHARS.filter((c) => c.gbpId).map((c) => [c.gbpId!, c.key]));

export const isGbpKey = (key: string): boolean => /^g\d{3}$/.test(key);

/** Display name of a character key, or null. */
export const characterNameOf = (key: string): string | null => BY_KEY.get(key)?.name ?? null;

/** Every character a GBP model can belong to (the characters with a GBP number), for the review table's picker, in GBP order. */
export function gbpPickList(): Array<{ key: string; name: string; band: string }> {
  const bandName = new Map(bandsData.bands.map((b) => [b.key, b.name]));
  return CHARS.filter((c) => c.gbpId)
    .sort((a, b) => a.gbpId! - b.gbpId!)
    .map((c) => ({ key: c.key, name: c.name, band: bandName.get(c.band) ?? c.band }));
}

/** Costume part of a GBP folder name -> id-safe slug (`casual-2023` -> `casual_2023`, `live_default` -> `live_default`). */
export function gbpCostumeSlug(raw: string): string {
  const s = raw.toLowerCase().replace(/\.(model\.json|json|asset)$/i, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return s || 'default';
}

/** Library model id of a GBP model: `<key>_gbp_<costume>`, e.g. `g001_gbp_casual_2023`, `001_gbp_school_winter`. */
export function gbpModelId(characterKey: string, costume: string): string {
  return `${characterKey}_gbp_${gbpCostumeSlug(costume)}`;
}

export const isGbpModelId = (id: string): boolean => /^(?:g\d{3}|\d{3})_gbp(?:_|$)/.test(id);

/**
 * Everyday outfits of a GBP character: casual wear (`casual`, `casual_summer-2023`, ...), school uniforms (`school_winter`, ...) and
 * the band's default stage outfit (`live_default`). One-click matching imports only these and the director only offers these;
 * event, birthday and collaboration outfits are imported by hand (they still belong to the character) and picked by hand.
 */
export function isGbpDailyCostume(costume: string): boolean {
  const s = gbpCostumeSlug(costume);
  return /^(?:casual|school)(?:_|$)/.test(s) || s === 'live_default';
}

/** A library model id is a GBP outfit the director may offer (non-GBP ids are not this function's business: true). */
export function isDirectorGbpOutfit(id: string): boolean {
  if (!isGbpModelId(id)) return true;
  return isGbpDailyCostume(id.replace(/^[^_]+_gbp_?/, ''));
}

// ---------------------------------------------------------------------------------------------------------------------------
// One-click recognition

export type MatchConfidence = 'high' | 'medium' | 'low' | 'none';

export interface GbpMatchInput {
  /** Path of the model file inside the package (`a/b/001_casual-2023/model.json`). */
  path: string;
  /** Other names found in the model: moc / texture file names, Unity bundle names (`live2d/chara/001_casual-2023`). */
  refs?: readonly string[];
  /** The model is Cubism 2 (`.moc`): only then is a leading 3-digit number read as a GBP character number. */
  legacy: boolean;
}

export interface GbpMatch {
  characterKey: string | null;
  /** Raw costume text (folder name without the character part), `''` when unknown. */
  costume: string;
  /** Suggested library id (null when no character was recognised). */
  id: string | null;
  confidence: MatchConfidence;
  /** Everyday outfit (casual / school / live_default): imported by one-click matching; other outfits default to "skip". */
  daily: boolean;
  /** Human-readable reasons (Chinese), strongest first. */
  evidence: string[];
}

interface Hit {
  key: string;
  score: number;
  costume: string | null;
  why: string;
  /** Distance of the source from the model file (0 = its own folder / file name). */
  dist: number;
}

const toSimplified = (s: string) => [...s].map((ch) => KANJI_TO_SIMPLIFIED[ch] ?? ch).join('');
const stripExt = (s: string) => s.replace(/(\.bytes)?$/i, '').replace(/\.(model3?\.json|moc3?|png|json|asset|mtn|exp3?\.json|physics3?\.json)$/i, '');
const GENERIC = new Set(['', '.', 'live2d', 'chara', 'model', 'models', 'gbp', 'bandori', 'assets', 'asset', 'export', 'data', 'output', 'rip', 'texture', 'textures', 'motions', 'expressions']);

interface NameRule {
  key: string;
  /** Lower-case romaji tokens: all of `full` (given + family) = strong, `given` alone = medium. */
  given: string;
  family: string;
  /** Unique extra tokens (stage names, nicknames) = medium. */
  extra: string[];
  /** CJK spellings that identify the character on their own (full names, unique nicknames) = strong. */
  cjkFull: string[];
  /** Given names (2+ characters) = medium. */
  cjkGiven: string[];
}

function buildRules(): NameRule[] {
  const rules: NameRule[] = [];
  for (const c of CHARS) {
    const p = NAME_PARTS[c.key];
    const ja = JA_NAMES[c.key];
    if (!c.gbpId || !p || !ja) continue;
    const aliases = c.aliases ?? [];
    const latin = aliases.filter((a) => /^[a-z0-9²]+$/i.test(a)).map((a) => a.toLowerCase().replace('²', '2'));
    const cjk = aliases.filter((a) => !/^[a-z0-9²]+$/i.test(a));
    rules.push({
      key: c.key, given: p.givenR, family: p.familyR, extra: latin,
      cjkFull: [...new Set([c.name, ja.full, ja.full.replace('ヶ', 'ケ'), toSimplified(ja.full), ...cjk])],
      cjkGiven: [...new Set([ja.given, toSimplified(ja.given), p.given, ...(p.kana ?? [])])].filter((g) => [...g].length >= 2),
    });
  }
  return rules;
}

let RULES: NameRule[] | null = null;
const rules = () => (RULES ??= buildRules());

/** Romaji names / stage names that are also ordinary words in folder names (`christmas_eve`, `layer`): weak evidence only. */
const WEAK_TOKENS = new Set(['eve', 'ran', 'aya', 'rei', 'lock', 'layer', 'masking', 'maya', 'tae']);

const tokensOf = (s: string) => s.toLowerCase().replace(/²/g, '2').split(/[^a-z0-9]+/).filter(Boolean);

/** Name hits in one piece of text. */
function nameHits(text: string, dist: number): Hit[] {
  const out: Hit[] = [];
  const toks = tokensOf(text);
  const tokSet = new Set(toks);
  const simp = toSimplified(text);
  for (const r of rules()) {
    if (tokSet.has(r.given) && tokSet.has(r.family)) out.push({ key: r.key, score: 90, costume: null, why: `「${text}」含罗马音全名 ${r.given} ${r.family}`, dist });
    else if (tokSet.has(r.given) || toks.some((t) => t === `${r.given}${r.family}` || t === `${r.family}${r.given}`)) {
      const full = !tokSet.has(r.given);
      out.push({ key: r.key, score: full ? 90 : WEAK_TOKENS.has(r.given) ? 40 : 60, costume: null, why: `「${text}」含罗马音${full ? '全名' : '名'} ${r.given}`, dist });
    } else {
      const ex = r.extra.find((e) => tokSet.has(e));
      if (ex) out.push({ key: r.key, score: WEAK_TOKENS.has(ex) ? 40 : 60, costume: null, why: `「${text}」含别名 ${ex}`, dist });
    }
    const full = r.cjkFull.find((n) => text.includes(n) || simp.includes(n));
    if (full) out.push({ key: r.key, score: 90, costume: null, why: `「${text}」含名字「${full}」`, dist });
    else {
      const g = r.cjkGiven.find((n) => text.includes(n) || simp.includes(n));
      if (g) out.push({ key: r.key, score: 55, costume: null, why: `「${text}」含名「${g}」`, dist });
    }
  }
  return out;
}

/** A leading GBP character number: `001_casual-2023`, `chara/036_live_default`. */
function numberHit(text: string, dist: number): Hit | null {
  const m = /(?:^|[\\/])(\d{3})_([^\\/]+)$/.exec(text) ?? /^(\d{3})_(.+)$/.exec(text);
  if (!m) return null;
  const key = GBP_ID_TO_KEY.get(Number(m[1]));
  if (!key) return null;
  const costume = m[2]!;
  return { key, score: 100, costume: /^general$/i.test(costume) ? null : costume, why: `「${text}」开头 ${m[1]} 是 GBP 角色编号（${characterNameOf(key)}）`, dist };
}

/** Folder name with recognised name parts removed: what is left describes the outfit. */
function costumeFrom(text: string, key: string): string {
  const r = rules().find((x) => x.key === key);
  let s = text;
  if (r) {
    for (const n of [...r.cjkFull, ...r.cjkGiven]) s = s.split(n).join(' ');
    const drop = new Set([r.given, r.family, ...r.extra, `${r.given}${r.family}`, `${r.family}${r.given}`]);
    s = s.split(/([^A-Za-z0-9]+)/).filter((t) => !drop.has(t.toLowerCase())).join('');
  }
  return s.replace(/^\d{3}(?=[_\-\s]|$)/, '').replace(/^[\s_\-.]+|[\s_\-.]+$/g, '').replace(/[\s_\-.]{2,}/g, '_');
}

/**
 * Recognise the character and outfit of one GBP model. Sources, nearest first: the model file's own folder, the file name,
 * the parent folders, then the names inside the model (moc / textures / bundle names). A GBP character number beats a name;
 * a nearer source beats a farther one; two different characters at the same strength make the result `low`.
 */
export function matchGbpModel(input: GbpMatchInput): GbpMatch {
  const parts = input.path.replace(/\\/g, '/').split('/').filter(Boolean);
  const file = parts.pop() ?? '';
  const fileStem = stripExt(file);
  const sources: Array<{ text: string; dist: number }> = [];
  const dirs = [...parts].reverse();
  if (dirs[0] !== undefined) sources.push({ text: dirs[0], dist: 0 });
  if (fileStem && !/^model$/i.test(fileStem)) sources.push({ text: fileStem, dist: 0 });
  dirs.slice(1).forEach((d, i) => sources.push({ text: d, dist: i + 1 }));
  for (const r of input.refs ?? []) {
    const clean = stripExt(r.replace(/\\/g, '/'));
    if (clean) sources.push({ text: clean, dist: 5 });
  }

  const hits: Hit[] = [];
  for (const s of sources) {
    if (GENERIC.has(s.text.toLowerCase())) continue;
    const last = s.text.split('/').pop() ?? s.text;
    if (input.legacy) {
      const n = numberHit(s.text, s.dist) ?? numberHit(last, s.dist);
      if (n) hits.push(n);
    }
    hits.push(...nameHits(last, s.dist));
  }
  if (hits.length === 0) {
    return { characterKey: null, costume: '', id: null, confidence: 'none', daily: false, evidence: ['目录名、文件名和模型内的文件名里都没有认出角色编号或名字'] };
  }
  // strongest first, then nearest
  hits.sort((a, b) => b.score - a.score || a.dist - b.dist);
  const best = hits[0]!;
  const rivals = hits.filter((h) => h.key !== best.key && h.score >= best.score && h.dist <= best.dist);
  const others = [...new Set(hits.filter((h) => h.key !== best.key).map((h) => h.key))];

  let costume = best.costume ?? hits.find((h) => h.key === best.key && h.costume)?.costume ?? null;
  if (costume === null) {
    const own = sources.find((s) => s.dist === 0 && !GENERIC.has(s.text.toLowerCase()));
    costume = own ? costumeFrom(own.text, best.key) : '';
  }
  let confidence: MatchConfidence = best.score >= 90 ? 'high' : best.score >= 55 ? 'medium' : 'low';
  if (rivals.length > 0) confidence = 'low';
  else if (confidence === 'high' && best.dist >= 5 && best.score < 100) confidence = 'medium';

  const evidence = [...new Set(hits.filter((h) => h.key === best.key).map((h) => h.why))].slice(0, 3);
  if (others.length) evidence.push(`另有线索指向 ${others.map((k) => characterNameOf(k) ?? k).join('、')}，请核对`);
  if (!costume) evidence.push('没有认出服装，暂记为 default');
  const daily = isGbpDailyCostume(costume);
  if (!daily) evidence.push('不是日常装（便服 / 校服 / 默认演出服）：默认跳过，需要时取消跳过手动导入');
  return { characterKey: best.key, costume, id: gbpModelId(best.key, costume), confidence, daily, evidence };
}
