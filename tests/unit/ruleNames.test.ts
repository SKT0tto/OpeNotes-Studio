import { describe, expect, it } from 'vitest';
import { runBreakdown } from '../../server/llm/director';
import { RuleProvider } from '../../server/llm/ruleProvider';
import { runScenes } from '../../server/llm/sceneRunner';
import { mentions, nameIndex } from '../../shared/director/ruleDirector';
import { fixtureCatalog } from './helpers/directorCatalog';

// characters straight from characters.json: no nickname, no manifest aliases (like freshly imported Girls Band Party models)
const cat = fixtureCatalog(['001', 'g001', 'g005', 'g031', 'g032']);

const RAS = `录音棚的灯还亮着。和奏瑞依抱着贝斯，靠在调音台旁边。
朝日六花推门进来，手里拎着两罐果汁。
“瑞依前辈！我刚才在楼下练了一遍新曲！”六花笑着说。
瑞依接过果汁，愣了一下。“……这么晚还在练？”
六花挠挠头：“因为、因为想快点跟上大家嘛。”
瑞依沉默了一会儿，忽然站起来，把贝斯背好。
“那就再合一次。”瑞依说，“从副歌开始。”
六花眼睛一下子亮了：“好！”`;

const SAME_STAGE = `放学后的仓库里，户山香澄抱着吉他转了一圈。
“有咲！今天有客人要来哦！”香澄大声说。
市谷有咲从键盘后面抬起头，叹了口气：“你又没先说一声。”
门口传来轻轻的敲门声。高松灯握着笔记本，站在楼梯边。
“那个……我听说这里可以练习。”灯小声说。
香澄眼睛一亮，跑过去拉住她的手：“欢迎！一起唱吧！”
有咲接过笔记本，看了很久。“……不坏啊。我来配和弦。”
灯抬起头，笑了一下。“谢谢。”`;

async function speakers(text: string): Promise<{ cast: string[]; lines: Array<[string, string]> }> {
  const deps = { provider: new RuleProvider(cat), cache: null, catalog: cat, now: () => 7000 };
  const { project } = await runBreakdown(deps, text, '测试', 'g1');
  const items = await runScenes(deps, project, project.scenes.map((s) => s.id), ['scene'], 'g2', 3);
  const key = new Map(project.cast.map((c) => [c.id, c.characterKey ?? '']));
  return {
    cast: project.cast.map((c) => c.characterKey ?? ''),
    lines: items.flatMap((i) => i.result!.scene.beats.filter((b) => b.kind === 'dialogue').map((b): [string, string] => [key.get(b.speakerId ?? '') ?? '', b.text])),
  };
}

describe('rule director names', () => {
  it('knows every character by the given name a novel uses', () => {
    const idx = nameIndex(cat);
    expect(mentions(idx, '六花笑着说，瑞依点头，香澄和有咲').map((m) => m.key)).toEqual(['g032', 'g031', 'g001', 'g005']);
  });

  it('takes a one-character name for the lamp or the word it is part of, never for the person', () => {
    const idx = nameIndex(cat);
    expect(mentions(idx, '录音棚的灯还亮着，台灯也开着。').map((m) => m.key)).toEqual([]);
    expect(mentions(idx, '灯小声说。爱音看着灯，又和灯一起走了。').map((m) => m.key)).toEqual(['001', '002', '001', '001']);
    expect(mentions(idx, '夜里，市谷家的仓库亮着灯。她开了灯，又关了灯。').map((m) => m.key)).toEqual([]);
    expect(mentions(idx, '香澄叫了灯一声，陪着灯走到门口。').map((m) => m.key)).toEqual(['g001', '001', '001']);
  });

  it('casts and attributes a Raise A Suilen scene from the given names', async () => {
    const r = await speakers(RAS);
    expect(r.cast).toEqual(['g031', 'g032']);
    expect(r.lines.map(([k]) => k)).toEqual(['g032', 'g031', 'g032', 'g031', 'g031', 'g032']);
  });

  it('attributes the Poppin\'Party × MyGO scene line by line', async () => {
    const r = await speakers(SAME_STAGE);
    expect(r.lines.map(([k]) => k)).toEqual(['g001', 'g005', '001', 'g001', 'g005', '001']);
  });
});
