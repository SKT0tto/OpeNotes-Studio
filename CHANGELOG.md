# Changelog

## 1.3.1

**GBP 模型需要的 Cubism 2 运行库可以一键获取了。**

- 导入核对页新增「一键获取」。同意 Live2D 许可协议后，程序从第三方镜像（jsDelivr 上的 dylanNew/live2d，固定到 2016 年那一次提交）下载 `live2d.min.js`，只保存到本机 `vendor/`。
- 下载后核对 SHA-256，必须和维护者审过的版本一致（`e4ea1f18…6b3ddd08`），对不上就拒绝保存。
- 这个镜像不是 Live2D 官方的；不想用的话，仍可以「选择 live2d.min.js…」选自己持有的文件。程序本身和仓库依旧不包含这个文件。

## 1.3.0

**支持少女乐团派对（GBP）的 Live2D 模型。** GBP 的 35 位角色成为正式角色，来自 Poppin'Party、Afterglow、Pastel＊Palettes、Roselia、Hello, Happy World!、Morfonica、RAISE A SUILEN 七个乐队。他们和 MyGO!!!!!、Ave Mujica 的角色一样，AI 导演、AI 助手和配音插件都能用，也能和这些角色同台演出。GBP 里的 MyGO!!!!! 模型会挂到对应角色名下，作为她们多出来的服装。

- 导入：在「本地导入」里扫描 GBP 的 Cubism 2 模型文件夹，「一键匹配」会按编号、文件名和角色名认出每个模型是谁、哪套衣服。核对表里可以改角色和服装，也可以跳过某一行，确认后再导入。
- 默认只导入日常服装，也就是便服、校服和默认演出服。活动、生日等其他服装默认跳过，并写明原因，取消跳过就能导入。AI 导演只从日常服装里挑。
- 显示 GBP 模型需要 Cubism 2 运行库 `live2d.min.js`。Live2D 官方已停止提供下载，本程序不内置，也不替你下载。在导入页同意 Live2D 许可协议后，选择你自己持有的文件，它只保存在本机的 `vendor/` 目录。缺这个文件时，GBP 角色显示为带名字的占位，其他角色和背景照常显示。
- 新乐队的站位是按各人职位推出的默认值，之后可能校正。角色之间的称呼目前先补了主要角色。
- 规则导演（不用 AI 时）能认出所有角色的名字。单字的名字只在当人名用的位置才算，「录音棚的灯」「仓库亮着灯」里的「灯」不会被当成高松灯。
- 运镜：移动时不再让两个人互换左右，也不会穿过站着不动的人。有人走位的镜头，按走完后的位置取景。
- 站位：中间几个位置的间距和两侧一样宽，人多时脸不再挤在一起。
- 地点条只显示地名，不再带上背景标题里的「日 / 傍晚 / 夜」。

## 1.2.0

**AI 配音插件 v0.2.0（单独下载 `openotes-plugin-gpt-sovits-v0.2.0.zip`，需要主程序 1.2.0）：按情绪换参考音频，角色名读对。** 主程序这一版只是让项目能记下每句配音用的参考音频，不装插件一切照旧。

- 配音插件：可以给每个角色按情绪配置参考音频（「配音」面板里角色卡片的「情绪参考音频」，可按文件名标签自动填，填完需自己检查再保存），每一句台词也可以在检查器的「参考音频」里单独指定（按情绪 / 默认参考 / 某个情绪的音频 / 自定义），改了之后这一句会提示需要重新生成；没设情绪参考的角色和已生成的配音完全不受影响。
- 配音插件：发给 GPT-SoVITS 的日语里，容易被读错的角色名（燈、楽奈、立希、豊川 等）会改成片假名读音（トモリ、ラーナ、タキ、トガワ），不会读错的名字保持原样；台词里显示和保存的仍是汉字写法，已生成的配音不受影响。

## 1.1.1

- 时间轴：规则导演自动生成的虚线关键帧现在可以点选，按 Delete 或点「不再自动生成」就不会再冒出来（删除是一步撤销）；被屏蔽的位置会留一个灰色斜线标记，双击即可恢复。也可以在属性面板里把它「转为关键帧」。

## 1.1.0

**插件系统。** 可选功能现在以插件的形式单独发布，主下载包里不含任何插件。把插件 zip 解压到软件文件夹（得到 `plugins/<名字>/`）再重启，编辑器里就会出现它的按钮和面板；不装插件，一切照旧。坏掉的插件只会在启动日志里报一行并被跳过。更新软件时不会动 `plugins/` 文件夹。说明见发布包里的 `docs/PLUGINS.md`。

**实验性的 AI 配音插件：GPT-SoVITS 自动配音（单独下载 `openotes-plugin-gpt-sovits-v0.1.0.zip`）。** 用你自己运行的 GPT-SoVITS 和模型给对白配日语。这是实验性功能：效果取决于你的模型和参考音频，可能读漏、读错或语气不对，请试听后再用。

- AI 把中文台词译成口语日语，按角色的性格说话；角色之间的称呼和自称按原作来（例如爱音叫灯「ともりん」、灯叫立希「立希ちゃん」），称呼数据整理自萌娘百科的角色称呼一览。
- 自动匹配：只填一个「模型文件夹」（GPT-SoVITS 整合包或下载的模型包都行，可以直接粘贴带引号的路径），自动认出每个角色的模型和参考音频，可以在核对表里换模型版本、换参考音频并试听，然后「应用并保存」。
- 合成后自动检查明显的漏读，疑似漏读会换个种子重来（最多 2 次），仍不确定的会提示你试听。
- 单句「重新合成」「重新翻译并合成」，每次都保留成新版本，可以撤销回到之前的版本。取消或连接失败时，已有的配音不会丢。
- 播放时语音随时间轴播放，说话人的嘴随声音开合；配音句会至少持续到语音说完，打字途中点击只补全文字、不打断语音。音量可调。

**主程序里的配音支持。** 项目可以带每句的配音（不装插件也能正常打开和播放带配音的项目）。旧项目和不带配音的项目，时间和画面都和以前一样。

## 1.0.3

**倍速更多选择，也能自己填。** 编辑器预览和播放页的速度菜单从 5 档增加到 11 档（0.25× 到 4×，常用的 0.75×、1.25×、1.5× 都有）；选「自定义…」可以直接输入 0.1× 到 8× 之间的任意倍速（如 1.3、1.3x、130%），回车确定，Esc 取消。

**编辑器里也有 logo 了。** 编辑器顶栏最左边显示新的字符 logo，窗口较窄时换成方形图标。

## 1.0.2

**新 logo。** 新的字符 logo「OPENOTES / STUDIO」：宽体几何字形、粗细一致的笔画，标题画面上是应用的蓝紫粉渐变，网站和 README 上是项目的粉色与深色，图标是「ON / STUDIO」。

**拖动进度条后动作和物理更准。** 拖到某个时刻时，角色的动作、头发和衣服的物理会一步步算过去，不再在下一帧一下甩一大步；动作也准确落在拖到的时刻（以前会落在往前 0.5 秒的位置，第一帧还是旧姿势）。从不同位置拖到同一时刻，画面现在一致。

**Claude 能看图了。** 用 Claude 时，你附的图和 AI 自己截的画面都会真正发给它（以前会被悄悄丢掉）。如果当前 AI 确定看不到图（比如关了看图，或本地模型不支持又没配视觉模型），附图按钮会变灰并提示，粘贴和拖入图片也会被拦下。

## 1.0.1

**生成更不容易被截断。** 分场、场景生成和长句拆分，每次调用允许的输出都提高到估计用量的 2 倍（上限 32768 token）。用不完的额度不计费，生成内容和平时的花费不变；思考型模型（如 deepseek-flash）的思考也算在额度里，以前容易因此被截断、重试或失败，现在大多一次就能写完。

**自动更新。** 从这一版起，可以双击 `Update-Windows.cmd`（macOS / Linux 运行 `./update.sh`）升级到以后的版本：只替换有变动的文件，不碰你的项目、设置和素材，替换前自动备份，`--rollback` 可以还原。之前下载的 1.0.0 没有这个脚本，需要手动下载一次 1.0.1。

## 1.0.0

**1.0.0 正式版。** 包含 1.0.0 测试版（见下方 1.0.0-beta.1）的全部内容，以及下面的更新。已有项目可以直接打开，经典模式的镜头输出不变。

**AI 合二为一。** AI 助手和「AI 生成」合并成一个以对话为主的「AI」面板：只有一条对话流和一个输入框，生成是输入框旁的一个动作。导入小说后的第一次生成就是这段对话的第一轮，进编辑器后接着聊、接着改。生成结果和助手的修改用同一种卡片，都可以勾选、应用和一步撤销。没有设置 AI 模型时，面板会如实说明这次用的是规则生成（非 AI），并提供设置入口。导入小说的分场界面也一起改版：左边是原文，右边是 AI 的分场过程。

**长台词按语义和情绪拆开。** 对话框最多显示两行，以前超过两行的部分会被直接截掉。现在第一次生成时，AI 会在语气和情绪转折处把一段长话拆成同一个人的连续几句。仍然放不下的句子交给第二步再拆，每一段都会核对与原文一字不差，并且不超过两行，必要时还会给后面的句子换表情和动作。续句默认保持镜头，只有情绪真正升高时才推近。没有设置 AI 时，按标点和转折词拆分。

- 编辑器显示每句的行数（如「2/2 行」），超长的句子有标记、「自动拆分」按钮（一步撤销），剧本列表顶部有「检查过长台词」。旧项目不会自动改变，你点了才拆。
- 「展开显示」：需要整句一起出现时，可以让对话框显示更多行。4–6 行时对话区向上长，更多时随打字滚动。只有你在编辑器里手动打开，或明确让 AI「完整显示 / 不要拆」时才会生效；自动生成和自动拆分永远不会打开它。
- AI 助手只有在你明确要求时才会拆句或展开；做其他修改时，它只会提醒你哪些句子超长。

**首页自定义背景。** 标题画面的背景可以选自动、指定的素材库背景、你自己上传的图片或渐变，还可以调暗化程度，刷新后保留。

### 补充更新（2026-10-31，版本号保持 1.0.0）

- 新增自动更新：Windows 双击 `Update-Windows.cmd`（macOS / Linux 运行 `./update.sh`），从 GitHub 检查新的正式版，只下载并替换有变动的文件。`data/`、`.env`、`studio.config.json`、素材和 Live2D Core 不会被动到；你在标签工作台改过的背景标签会和新版合并；替换前自动备份，`--rollback` 可以还原。从这个包开始才带更新脚本，之前下载的 1.0.0 需要再手动下载一次。
- 说话标签处理更准确：「“……”立希说。」「立希说：“……”」这类标签会从对话框里去掉；角色转述别人的话（「她说：『明天见。』」）原样保留；以「知道」「小道」结尾的叙述不再被误删；被误标成台词的叙述不再拆成碎片。
- 单次调用的输出上限统一提高到 32768 token（原来 OpenAI 兼容接口是 8192，Claude 是 16000）。思考型模型（如 deepseek-flash）的思考也算在里面，很长的独白段落或一次拆很多长句时不再容易被截断。

## 1.0.0-beta.1

**1.0.0 测试版。** 这是 1.0.0 正式版之前的公开测试版，在 GitHub 上标为预发布（Pre-release），「下载最新版」仍然指向稳定版 0.6.1。欢迎试用并反馈问题。已有项目可以直接打开，经典模式的镜头输出不变。

**插入镜头只拍正在演奏的乐器。** Live2D 角色手里没有道具，程序也不知道手在哪，「手部 / 下半脸」插入镜头经常只拍到腰和腿。现在带人物的插入镜头只用于穿演出服、正在演奏的角色（目标固定为乐器）；其他情况自动改成近景（经典）或中景（运镜）。AI 导演、AI 助手和编辑器都按这条规则；空镜（天空、信号灯等没有人物的插入背景）不受影响；旧项目里已有的手部插入照常显示。

**「角色：……」保留对话框。** 只有标点的台词（「……」「——」「！？」以及「灯：……」这种剧本写法）是有意义的台词，现在一定保留为对白、带名牌和对话框，不会再被当成无声镜头隐藏。规则导演也认得「名字：台词」的剧本格式（冒号前对得上在场角色时）。

**心声压暗只暗背景。** 压暗（dim）不再把人物一起压暗：只有背景变暗，人物、对话框和界面保持原样，强度也调轻了（背景亮度 ×0.65，原来是整个画面 ×0.5）。

**首页看板角色可自选。** 标题画面右侧的 Live2D 角色可以自己挑选，在「调整」模式下拖动位置、缩放大小，点击会有反应。

**AI 助手：长期记忆（实验性）。** 助手现在能跨对话记住你的演出偏好（「特写别用这么多」「回忆一律用色带边」「灯说话时镜头别晃」）：你说「记住 / 以后 / 一律…」时直接保存，并在对话里显示一张记忆卡片（可撤销）；它从你的反复纠正里推测出的倾向只会以「要记住吗？」卡片提出，由你确认；「把第3句改成特写」这类一次性编辑不会被记住。记忆分全局和本项目（可只针对某个角色），每条有类别（镜头 / 特效 / 站位表演 / 节奏 / 其他）。当前指令优先于记忆，本项目的优先于全局的。助手面板的「记忆」里可以查看、编辑、开关、删除记忆和切换范围，也可以整体关闭记忆功能（关闭后助手的行为与之前完全一致）。

- AI 导演生成整场时会参考镜头 / 特效 / 站位表演 / 节奏类的记忆（只作为倾向，不压过导演规则和故事的合理性）；生成面板显示「本次参考了 N 条偏好」，可以关掉后重新生成对比。没有记忆或关掉时，导演请求与之前逐字节相同。
- 助手面板新增「按偏好检查本场」按钮：让助手按已保存的风格偏好检查当前场景，只修正明显违反的地方，结果是普通的变更卡片，可勾选、可撤销。
- 「对话中不要一直使用双人」这类不指向具体句子的风格说法，会被当作长期偏好保存（不会直接去改项目），记忆文字忠实于原话；「别管了 / 算了 / 不用了」会删除对应的记忆，不会留下互相矛盾的记忆。真实 DeepSeek 实测：保存、回忆、删除、不误记一次性编辑均为 6/6（一次性编辑 18/18）。
- 以上功能均标为「实验性」，效果可能不稳定。记忆保存在 `data/memories.json`（不会提交到仓库）。

## 0.6.1

### 补充更新（2026-10-25，版本号保持 0.6.1）

- 编辑器新增「放映」入口：先保存当前项目，再打开播放器；保存失败时留在编辑器，避免播放旧内容。
- 重构播放器界面，统一为工作室的深色风格，集中提供进度、场景切换、播放速度、自动推进和画幅控制。
- 新增沉浸式原生全屏：播放、暂停和刚进入全屏时，闲置后均会收起外层控制栏；移动鼠标或使用键盘可唤回，Esc 可退出全屏。
- README 改写为中文，重新整理功能介绍、上手流程、AI 配置与项目管理说明，并加入主页、编辑器、播放器和全屏放映的示例截图。

**New title screen.** The home page is now laid out like a game title screen: the latest project's background fills the screen (a random scene background or a gradient when there is none), one idling Live2D character stands on the right, and a title menu on the left offers 导入小说开始, 继续, 新建空白项目, 打开示例, 导入项目文件 and AI 设置, with arrow-key navigation. Recent projects sit in a strip at the bottom; 全部项目 opens a searchable grid with batch management. The character loads after the first paint, stays still with reduced motion and stays silent when Live2D Core or the model is missing. The layout stacks on narrow windows.

**AI assistant: find and batch-edit.** The assistant can look up lines by scene, range, speaker, kind, text, emotion, shot, intent, focus, effects, background, who is actually on screen, timing or lock state, and change all of them at once ("整部作品里灯的特写都改成中近景"). A batch is one grouped change card and one undo step; locked lines are listed for confirmation.

**AI assistant: small scripts.** For edits no tool covers ("每隔三句插一个反应镜头", "按台词字数重新分配停顿"), the assistant writes a short script. It runs in a sandbox (QuickJS/WASM) on a read-only copy with time, memory and output limits, and can only propose changes, which go through the usual checks, lock confirmation and change card; the script is shown in the card. Live mode never applies script changes on its own.

In our evaluation with real DeepSeek calls on original test stories: 21 of 23 find-and-batch cases and 8 of 8 script cases correct, no lock violations.

## 0.6.0

**Major update.**

Version 0.5.0 was skipped on purpose: this release is a big step, so it jumps straight to 0.6.0. It adds an AI assistant that edits your performance from plain-language instructions, a vision-capable assistant that checks its own work against the picture, and a VS Code-style dockable layout. Classic camera output and existing projects are unchanged.

**AI assistant (agentic mode).** Tell the AI what to change in plain language, down to the finest detail: a line's text, an expression, a small nudge, a pause, an entrance timing, an effect, the background, a camera keyframe, or locks.
- It finds the exact lines you mean: by your selection, by a quote (even a slightly misremembered one), by speaker or position, and across turns of the conversation.
- When a request is ambiguous, it asks instead of guessing.
- Every change is shown as a card (before to after, with the reason). Apply all, apply some, or reject. One Ctrl+Z undoes the whole change.
- It respects locks and asks before overriding them.
- Say "改回去" and a previous turn is undone exactly.
- An optional live mode applies small edits automatically.
- Token usage is shown.

**It sees the picture.** Attach screenshots or short videos (sampled into frames) and talk about what you see. The assistant can also capture stage frames itself, and it always checks its own picture-changing edits, showing thumbnails and the verification result in the change card. It works with your configured DeepSeek model; a separate vision model is optional.

**Dockable layout.** The editor now has a VS Code-style layout: drag, dock, resize and maximise every panel. Presets (default, AI work, storyboard review), a reset-layout command, and a layout remembered per user.

**Multi-select and box-select.** Select several lines in the script and the storyboard with Ctrl/Shift click or by dragging a box. The AI assistant works on the selection.

**Fixes and additions.**
- A mid-scene background change now keeps the people visible (the AI used to pick an empty shot).
- The AI reports who is really on screen.
- Head tilt (low head / raise head) was added.

**Measured quality.** In our evaluation with real DeepSeek calls on original test stories, about 80 realistic instructions were 99% correct, all 9 picture cases passed, with 0 unintended edits and 0 lock violations.

**Compatibility.** Classic camera output and existing projects are unchanged.

## 0.4.0

Original-style screen effects. They are generated in code: no game assets are included, and the fog edge is a procedural shader, not a game texture. Existing projects render as before: `memory_glow` is unchanged, and the classic and travel goldens are untouched.

**Memory / flashback.** A soft, cloudy white fog edge is the default (white bands are an option, or both), with cool, warm, sepia and mono tones. A memory is entered and left through white, the way the original does it: the screen goes white, the effect switches underneath, the white clears. The background is also softened a little while a memory is on.

**Inner voice.** The scene dims for a character's inner voice; the dialogue, HUD and banner stay bright.

**Flash and white dip.** A white flash for a sudden moment, and a white dip transition (about a second of white) for cuts into or out of a strong light.

**Shake.** A short, decaying camera shake, for impacts.

**Daze.** A full-screen blur that takes colour away, with an optional eyelid that closes and opens with a soft edge.

**The AI director can use them.** In both classic and travel the model can choose these effects (prompt versions `scene-4` and `scene-4+travel-7`). The rule director (no AI) uses them in travel. All of them are editable keys on the timeline and in the inspector.

Tests: unit (`fxEffects`, `fxDirector`), classic and travel goldens unchanged, e2e `camera-system`, `perf-safety`, `play-demo`, `timeline`, `stage` and `editor-basic`. The new effects add well under 0.5 ms (daze under 2 ms) to the 95th percentile frame cost.

## 0.3.0

A much better AI director. The classic camera and the classic prompt are unchanged: the classic system prompt, schema and prompt version are byte-identical to 0.2.1, and classic compile output and goldens are untouched. Classic generation does benefit from the smarter chunking and the chunk-end fix below.

**Fewer wrong shots.** In our evaluation on original test stories (213 beats before, 218 after, same judge and criteria), beats judged unreasonable went from about 4% to about 1%, and reasonable beats from 74% to 93%. The three biggest failures are gone: shots on the wrong person (a line credited to the wrong speaker), validation rewriting a correct two-shot, and object close-ups being thrown away.

**Two-shots respect who is talking and who is on stage.** The pair is the speaker plus the person being spoken to or answering, and nobody who has not entered yet or has already left is put into it. Object inserts (a hand, a stone, a key) are kept when the text or the model's reason names a thing to show.

**Intents match the picture.** When a shot's intent contradicts the framing the shot itself describes (a "reveal" of somebody already on screen, a "release" that is closer than the shot before, an "emphasis" on a new person), it is relabelled and the reason says so.

**Travel prompt with examples.** The travel instructions now explain each intent with a right and a wrong example and include a short worked scene, so the model writes what a beat actually is.

**Smarter chunking.** Long scenes are cut by the measured cost per paragraph, each later chunk gets the last paragraphs, the last beats and who is on stage, and people already shown in a group shot are not announced as "not yet seen". This works for classic as well. A cached re-run plans the same chunks, so it hits the cache.

**No wasted strict-schema request.** A provider that does not support strict JSON schema is asked once per process; later requests go straight to the plain JSON mode.

**Chunk end is not scene end.** The model sometimes treated the end of a non-final chunk as the end of the scene and added a closing pull-back. Every non-final chunk now says that the scene goes on afterwards, and a deterministic guard downgrades a closing release or pull-out at the last beat of a non-final chunk (with a warning that gives the reason). In a small live check on original test stories, spurious scene-end pull-backs went from 3 of 7 chunk ends to 0 of 5.

Tests: unit (`directorChunking`: continuation note, classic prompt untouched, guard; director travel fixes), travel golden and classic goldens unchanged, e2e `camera-system` and `camera-regeneration`.

## 0.2.1

Playback performance and travel polish. The classic camera output is unchanged: classic compile output is byte-identical to 0.2.0 and classic frames render identically within one colour level (the golden tests are untouched).

**Smoother playback.** Far fewer dropped frames in the player and in the editor, on a classic and on a travel project: no spike when a camera move starts (shaders and textures are prepared before they are first drawn), cheaper hidden characters in travel scenes, a cache for the blurred background of a still classic shot, and the editor no longer re-renders its panels while a project plays (the time readout, slider and timeline playhead follow the player directly; the inspector follows twice a second).

**Travel: people are carried, not cross-faded.** A person who enters or leaves the frame during a camera move is now carried in and out by the camera instead of fading, so there is no double image; a fade stays only for somebody who is already on screen and has to disappear (at most 0.2 s). Moves take about one second, like the original (median about 1.1 s instead of 0.9 s).

**Reason text.** The reason of a travel shot in the shot panel and on the timeline no longer repeats its "运镜" prefix.

**Auto quality for slow machines (travel only).** When the frames of a travel scene keep taking longer than their budget to prepare, blurs run at a lower resolution and off-screen characters update less often; after a stretch of headroom it returns to normal by itself. It looks at the work of a frame, not at the time between frames, so a 30 fps cap or a power-saver mode does not trigger it. The classic camera never changes quality.

**Lower memory.** Background pictures that neither the current nor the next scene uses are released from the GPU, and the next scene's pictures are loaded ahead; a scene uploads only the costumes it starts in, and a costume worn later in the scene is uploaded just before it first appears.

Tests: unit (`qualityGovernor`, a compile / evaluate budget), e2e (`perf-safety`: GL state shortcut, released backgrounds, playhead outside React, quality fallback, blur cache, costume upload), travel golden v13, classic goldens unchanged. `scripts/perf/frame-work.mjs` is a headless frame-time harness for maintainers.

## 0.2.0

Camera travel mode: a second camera system that moves like Our Notes. The classic camera is untouched and stays the default; classic AI generation and compile output are byte-identical to 0.1.5.

**Classic / travel switch.** A switch in the toolbar chooses the camera system of the project, and every scene can override it. Existing projects keep classic.

**Moves inside one continuous space.** In travel mode the stage is one continuous space: the camera slides and pushes across it instead of cutting between unrelated framings, with parallax on the background. Every move has a reason (a narrative intent such as exchange, reaction, rupture or reveal); the move-or-cut decision, its distance and its duration come from that reason and the real geometry of who stands where. Cuts remain where the story calls for them (a reaction, a rupture, a new person into a close-up).

**Two-shots pair neighbours.** A two-shot frames the two people who are next to each other on the stage; someone standing between them stays in frame instead of being skipped.

**Reasons are visible.** The camera panel and the timeline show the reason of each shot, so you can see why the camera moved or cut and change it.

**AI director.** A travel prompt (`scene-3` + `travel-5`) and new intent fields let the model say why a shot exists. A `flow=cut` from the model is only a suggestion; deterministic code validates it against the geometry and rewrites a reason that contradicts it.

**Regenerate cameras.** When you switch to travel and some scenes have no travel direction yet, a notice offers to regenerate the camera of the current scene or of all those scenes. Only the camera is redone, through the usual diff preview, and your manual edits and locks are kept.

Tests: unit (`travelPolicy`, `travelOriginal`, travel golden v11, classic golden unchanged), e2e (`camera-system`, `camera-regeneration`).

## 0.1.5

Background assets, redone (v0.1.4 feedback: "backgrounds are hard to tell apart", "one scene can only have one background", "logos and name-card pictures were used as backgrounds", "answering a questionnaire one picture at a time is too tiring").

**Every background says what it is.** `asset-labels/backgrounds.json` now carries, for all 349 backgrounds, a unique `title`, a one-line `description`, `tags` and a `category` (scene 302 / insert 19 / decor 23 / event 5), imported by the idempotent `scripts/import-bg-content.ts` from the reviewed content pass. Ownership the user confirmed (bands, owner, residents, place) is never touched; the 37 review suggestions (name / place-type corrections and ownership doubts) are stored as pending `fixes` and are applied only when you accept them in the workbench. 18 low-resolution duplicate copies are linked to their master (`duplicateOf`). The catalog name of a background is its title.

**decor never reaches a scene by itself.** The old filter looked for a `decorative` kind that does not exist, so logos, plain colours and UI screenshots could be picked. One function (`shared/director/bgCategory.ts`) now decides: decor is never automatic, insert pictures (sky, signals, crossings) only for cut-away shots, event pictures only with a cue in the text (or a virtual stage in a performance), duplicate copies never. The AI catalogue lists them in separate tables, validation replaces a decor / insert / duplicate choice with a compliant background and says so, and the pickers hide decor behind "显示装饰素材" (a manual choice is still allowed and flagged by the continuity check).

**One scene, several backgrounds.** New `background` track (cut / dip to black / crossfade; purpose move / insert / time). Compile gives `bgSegments`; the world of the scene (camera, ground, people) stays that of the first full-size background and any other picture is fitted over it, so switching between 2048x1119 and 1600x900 pictures moves nobody (head frames change <= 0.005H, tested first). Older projects have no such track and compile byte-for-byte as before (golden hashes). The AI director: Pass 1 (`breakdown-3`) may list up to 3 `moves` inside a scene when the text states a change of place, Pass 2 (`scene-3`) puts the switches on beats (only backgrounds of the scene's set, cut-aways only with an insert shot without people) and validation repairs everything deterministically. The rule director finds "走出校门 / 来到车站前 / 回到…的房间" from the place words of the backgrounds themselves. Three new continuity checks (decor in the track, band conflict after a switch, more than 6 switches).

**Editor.** A 背景 lane at the top of the timeline (thumbnail blocks; double-click adds a switch through the picker, drag, Delete, lock, undo), key fields for picture / transition / seconds / purpose, "在此处切换背景…" in the inspector, switch badges on storyboard cards. The inspector's background `<select>` is now a popup grid shared with the asset browser: "适合本场景" first, then the others with the reason they do not fit.

**Asset browser and labelling workbench.** Cards show a thumbnail (server-made small PNG without any native image library, cached in `data/cache/thumbs/`; contact-sheet crop or a placeholder card when the library is missing), the bold title, the description (full text on hover) and badges (band colour, place, time, category, stage, owner, "同一画面 xN" with folded duplicates). Search covers title, description, tags, place, owner and id (all terms must hit, ranked). The new workbench (`/label` (standalone, no link from the editor), replaces the questionnaire): thumbnail grid grouped by place / band / category / confidence, click / Ctrl / Shift / drag-box selection, chip buttons for band, owner, place, category, time of day, indoor/outdoor and stage, red / yellow / green frames, a review queue with the large picture, the AI suggestion ("现值 -> 建议" with the reason, accept / reject), keyboard control (1-5 band, 0 generic, ? unknown, Enter confirm and next, E title, arrows, Space zoom, Ctrl+Z), progress bar, every change saved at once through the validating API and undoable, and it works without the asset library.

Tests: unit (bgTrack, p20, bgUi), integration (labels / thumbnails over HTTP), e2e (`bg-track`, `label-workbench`); the integration expectations follow the restored library (247 models / 349 backgrounds).

**Upload your own backgrounds.** The background picker (inspector, keyframes, timeline) and the asset browser's background tab have an 「上传背景」 button and accept drag and drop: PNG / JPG / WebP (converted to PNG in the browser, scaled down only when larger than the stage needs, short side >= 320 px). `POST /api/import/background` runs the existing import plan under the import lock; ids are `user_<sha256 prefix>`, so a repeated upload is reported as already in the library; the display name is kept in `backgrounds/<id>.meta.json` in the asset library (the committed label file is not touched). New uploads appear at once without a reload. Uploaded backgrounds can be deleted (`DELETE /api/import/background/:id`, `user_` ids only); `GET .../usage` lists the projects and scenes that use one and the confirmation warns about them.

**Entrance flicker fixed.** The Live2D engine only advances a model while it is rendered, so an actor waiting off screen piled up seconds of model time and applied it in one step on its first visible frame (physics reset, hair and clothes jumped from a stale pose). Hidden actors now keep updating every frame, and a model swapped into a slot drops time accumulated while it was off stage.

**Line-by-line preview.** The editor preview has a 「逐句」 switch (default off): playback holds at the end of each line and Space advances while playing. The setting is shared with the play page's 自动推进 checkbox and the in-stage HUD.

## 0.1.4

Fixes "some characters do not move" and "group shots are not harmonious" (v0.1.3 feedback).

**Frozen characters (root cause, present since 0.1.0).** The Cubism Core heap was configured at 32 MB. Loading the 6th-10th model of a project made the Core re-allocate its heap, and every model created before that kept views on the old heap: motions and parameters kept running in JS (so every parameter-based check passed) but the rendered output stopped. Which people froze depended on the model load order.
- Core heap default is now 256 MB, configurable with `cubismMemoryMB` in `studio.config.json` or `CUBISM_MEMORY_MB` (64-1024, delivered through `/api/health`, applied before the first model is created in the play page, stage lab and actor lab).
- Safety net: after every model load the library compares heap views; models left on an old heap are rebuilt (`[cubism] heap reallocated, reloading N models`) and the stage swaps the new instance in at once.
- Debug hooks `getActorVertexHash`, `getActorHeapStale`, `getActorScreenBoxes`; new e2e `liveness-real` (10-model project, sequential play and the s_2 -> s_3 -> s_4 -> s_1 -> s_5 jump order, 16:9 and 2.16:1, editor, and a forced 32 MB heap) checks vertices and head pixels instead of parameters.

**Group shots (3+ people) follow the original again.** Measured on the original: big tight heads (3 people 0.41H ... 6 people 0.29H on the wide frame), faces about 1.45 -> 1.21 head heights apart, faces never covered and always inside the frame, bodies and hair may overlap and leave the frame, never full-body. Replaces the 0.1.3 shrink-to-fit layout (heads 0.11-0.17H, zig-zag rows).
- One row, centred, equal pitch, head sizes pulled together (min/max >= 0.90), the middle person x1.04 and in front; a back row only for a real depth difference (a band's drummer, standing between two front faces) or beyond six people.
- Camera moves of a group are capped (push-in 1.05x, pan 0.024W) and the faces stay inside the frame at both ends.
- Style fields: new `framing.groupHead3 / groupHeadDecay / groupHeadMin / groupPitch3 / groupPitchStep / groupPitchMin / groupFaceShare / groupFaceEdge / groupEyeY / groupHeightEqualize / groupCenterBoost / groupDepthGap / groupBackScale / groupBackDrop / groupOneRowMax / groupFrontCrowded / groupOverflowScale / groupOverflowDrop / groupMoveZoom / groupPanShare`; the old `groupSpacing, groupRowSpacing, groupRowDrop, groupStaggerFrom, groupShrink, groupMinScale, groupEdgeMargin, groupWideStretch, groupRowDepthGap` are removed (stored overrides are ignored and listed as style issues). Two-shots are unchanged.

## 0.1.3

Fixes "the group shot (everybody in frame) looks crowded".

Measured on the real AI-generated projects in `data/projects` (daily scenes and band performances, 16:9 / 2.16:1, original reference t094 for comparison):

- Before: neighbouring faces were 0.51H apart for three people, 0.40H for four and 0.30H for five (16:9); with four and five people the head boxes overlapped by up to 30% / 51% (a face half covered by the next one), and the three-person layout was fixed to the right so the left head was cut by the frame edge (up to -0.16H) while the right side had a wide margin.
- After: faces keep at least 1.2-1.5 head widths between their centres, no head box overlaps another (0%), every head including the hair is inside the frame with at least 0.06H margin on both sides, and the arrangement is centred. Spacing (16:9): 3 people 0.54H, 4 people 0.39H, 5 people 0.28H (wide 2.16:1: 0.70H / 0.49H / 0.36H); bodies may overlap slightly, faces never.

Changes:

- Groups of three or more are laid out by head width instead of by fixed screen positions: the pitch between neighbouring faces is `framing.groupSpacing` head widths inside a row and `framing.groupRowSpacing` between a front and a back row person; the arrangement is centred and the camera zooms out as far as needed so that everybody (and a margin of `framing.groupEdgeMargin`) fits, also at the end of a push-in / pan.
- More people are drawn smaller (`groupShrink` per extra person, floor `groupMinScale`) and in two staggered rows: with a depth range in the blocking the far half is the back row (a band: the vocalist stays front centre, the drummer behind, the others left and right), otherwise groups of `groupStaggerFrom` or more alternate. The back row sits lower (`groupRowDrop`) and a little smaller (`groupBackScale`). Wide frames spread the spacing over the extra width (`groupWideStretch`).
- A group shot shows everybody on stage: a person who is present but not in the beat's focus is arranged with the others instead of standing half behind a neighbour.
- All of it is style data (global -> scene -> shot) with inspector fields in the "Framing" group, previewed instantly. The old `framing.groupFaceX0/1/2` values are replaced by these.

Download package and production run:

- GitHub Releases now carry a ready-to-run zip (`OpeNotes-Studio-v<version>.zip`, built by `.github/workflows/release.yml` on a `v*` tag, or locally with `npm run package-release`): the built app, `Start-Windows.cmd` / `start.sh`, docs, `asset-labels/` and `examples/`; no game assets, no Cubism Core, no tests (about 0.7 MB). Unzip it and double-click the start script (Node.js 22+ is needed): it installs the production dependencies on the first run, offers to download the Live2D Cubism Core from Live2D's official address after you accept the Live2D Proprietary Software License (`scripts/fetch-core.mjs`; answering no leaves it to the web wizard), starts the server and opens the browser. To upgrade, unzip the new version over the old folder and keep `data/` and `studio.config.json`.
- `npm run build` now also bundles the server to `dist/server/index.mjs`, and `npm start` runs that bundle (one port, default 5274, serves the web app and the API; no Vite, no tsx). The front-end-only packages (React, Pixi, zustand, immer, the Live2D engine) moved to devDependencies, so `npm ci --omit=dev` installs only what the server needs. `npm run start:dev` keeps the old tsx start.
- Fix: in a production build the web bundle's `/assets/*` files collided with the server's asset-library route; the bundle is now emitted to `/app/*`.

## 0.1.2

Fixes "several characters do not move at all in generated performances".

Root causes:

- Live-mode (band performance) models call their idle `idle_01`, not `idle01`; the compiler only looked for `idle01`, so the five musicians had no idle at all ("has no idle01 motion"), and the only motions they got were the long one-shot `play01_*` / `action_*` / `finish_*` clips. When a clip ended nothing replaced it: the motion queue ran dry and the character stood frozen for the rest of the scene.
- The engine's "return to idle when a one-shot finishes" callback never fires (the Live2D engine only calls `onFinish` for motions with audio), so the safety net the player relied on did not exist; any gap between a finished clip and the timeline's next idle event left the model without a motion.
- Bystanders in everyday scenes only ever got `idle01` (a 6 s loop, a few degrees of head sway, one blink); the rule director gave gestures to speakers only, so listeners looked frozen next to a gesturing speaker.
- Motion / expression ids the AI (or a hand edit) used that did not exist in the outfit the character wears at that moment were dropped (empty), and a costume change did not re-map them.

Fixes:

- Every model has an idle: `idle01`, `idle_01` (live-mode) or the first `idle*` family. Compiled motion lists always start in an idle loop and every one-shot is followed by it; instrument motions (`play*`) loop until something else is keyed.
- Engine guard (`Live2DActor.keepAlive`): a character that is on stage and whose motion queue is empty restarts its idle on the next frame, so nobody can stay frozen whatever went wrong (seek, refused start, missing event). A seek inside the motion that is already playing now really restarts it at the right position.
- Bystander reactions (rule director, no AI call, nothing written into the project): while somebody else speaks, a character that has been still for `performance.listenerReactGap` seconds (default 5) makes a small reaction (nod, glance, shy smile, thoughtful tilt) chosen from the line's emotion; hand-made / AI motion keys inside the line win, musicians keep playing, the moments are staggered per character. Style fields `performance.listenerReact` and `performance.listenerReactGap`.
- Resource validation: an unknown motion / expression id is mapped to the closest one the character's CURRENT outfit has (same family, same kind with another number, keyword category, emotion table, mild generic gesture) instead of being dropped; the compiler re-maps on a costume change and says so in the compile warnings. The AI validator uses the same mapping.
- Editor: jumping to a beat in another scene no longer blanks the preview for seconds; the new scene's background, models, motions and expressions load while the previous frame stays on screen, and only the final no-I/O swap happens with the stage hidden (within one frame).
- Timeline: rule-director ghost keys of one actor in one line get distinct ids (several reaction keys per line would have collided).
- Server: writing / reading calibration and project files retries on the short-lived Windows file locks (EPERM / EBUSY / EACCES) instead of answering 500.
- Dev hooks: `getActorMotion`, `stopActorMotion`, `stageProbe`.

## 0.1.1

- Preview frame: the editor preview, `/play`, Stage Lab, Actor Lab and storyboard thumbnails now keep the exact project frame shape (16:9, or 2.16:1 on the play page) in any window size, panel drag / collapse and browser zoom, letterboxed / pillarboxed and never stretched or cropped. One shared `AspectBox` (ResizeObserver) hosts every canvas
- LLM settings: the server re-reads `.env` on every request (no restart after editing a key); real environment variables win over `.env`, and a value saved in the AI settings panel wins over both
- The AI settings no longer claim "configured" without a usable key: empty and placeholder keys (`sk-ant-...`) count as missing, a hosted OpenAI-compatible endpoint needs a key, and the status says "filled in, not verified" / "verified" / "last call failed" from the real connection test and real generation results
- Generation failures are shown as failures: a 401 / timeout / network error never ends in "all scenes generated" or a passing continuity check; the dialog names the reason and the fix (for example "API key invalid or missing -> open AI settings"), lists succeeded and failed scenes separately and retries only the failed ones
- Changing a costume no longer flashes a black preview: the new model is loaded first while the previous frame stays on screen

## 0.1.0

First public release (renamed from the internal "Our Notes AI Story Studio").

- Asset indexer/browser, Live2D stage, original-style staging, timeline editor with locks and undo/redo
- AI director (Claude / OpenAI-compatible) and labelled rule director, diff review, continuity check
- One-click novel generation (txt/md import, GBK detection, cancel/resume)
- Redesigned start screen with environment checks
- Project export/import as `.openotes.json` (legacy `.ournotes.json` still accepted)
- Licensed GPL-3.0-or-later

## Unreleased

- First-run setup wizard (Cubism Core, asset import, AI key) and a real Core check on the home page
- Asset import from a local folder or zip: model3.json normalisation (site-style packages), SHA-256 / header validation, duplicate and conflict detection, label matching, import report
- Optional Haneoka checklist (links to site pages only, no downloads; server-enforced disclaimer)
- Cubism Core: one-click copy from Live2D's official URL or a user-chosen official file, after confirming the Live2D licence
- Step-by-step guide `docs/GUIDE_ASSETS.md`
