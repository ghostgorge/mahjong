# 雀思麻将 美术素材需求

这份文档写给 Codex：请照它生成一整套图片，打包成一个 zip。写给人看的说明在最后一节。

一共 107 张，分三批。每批单独可用，缺哪张游戏就继续用现在的画法，所以宁可少交，也不要交不合格的图。

| 批次 | 内容 | 张数 |
| --- | --- | --- |
| 第一批（最要紧） | 牌面零件 35，场景背景 12 | 47 |
| 第二批 | 角色头像 20，标题和图标 2，玩法插图 8，喊牌大字 5 | 35 |
| 第三批 | 桌布和木纹 7，成就奖章 15，飘落物 3 | 25 |

## 一、要解决的问题

1. **字看不清。** 现在牌面用宋体，横笔很细。手机上一张牌只有 22 到 45 像素宽，“一二三”只剩几根细线，“萬”糊成一团。
2. **字太小。** 图案只占牌面四成左右，四周留白太多。
3. **背景单薄。** 现在的场景是几何色块，没有光影和材质。

判断一张牌面图好不好，只看一条：**缩到 34 像素宽，一眼能认出是什么。** 漂亮排在后面。

## 二、工作方法

1. 建目录 `mahjong-art/`，按第三节的结构放文件。文件名和尺寸必须一字不差，程序按文件名读取。
2. 每张图的完整提示词 = 该系列的**公共提示词** + 表格里那一行的**画面内容**。两段都要发给生图模型，不要省略。
3. **先定样，再铺开。** 每个系列先做标了“定样”的那张，满意后把它作为参考图，再生成同系列其余的，保证像同一个人画的。
4. **字必须写对。** 每生成一张带字的图，都打开看一遍，多一笔、少一笔、写成别的字都要重做。同一个字连续三次写错，就改用脚本渲染：选一款 SIL OFL 许可的特粗黑体（如 Noto Sans SC Black，繁体字用 Noto Sans TC Black），按要求的颜色和尺寸输出，并在 `manifest.json` 里注明。
5. 生成尺寸可以和交付尺寸不同。先按模型支持的最接近比例生成，再裁切、缩放到交付尺寸，不要拉伸变形。
6. 每批做完运行第十三节的 `check.py`，修到没有“不合格”为止，再打开它生成的 `preview.png` 亲眼看一遍。
7. 打包成 `mahjong-art.zip`。超过 30 MB 就按批次拆成几个。

### 透明背景怎么做

- 模型支持透明背景就直接输出透明 PNG。
- 不支持时，先生成纯色底，再用脚本抠掉，并清掉边缘的杂色。**底色不要用绿色**，因为牌面和角色里都有绿色：
  - `tiles/` 用纯白底 `#FFFFFF`。这个目录可以直接交白底图，不用抠，我这边会处理。
  - `drift/petal.png` 是粉色，用纯绿底 `#00FF00`。
  - 其余用纯品红底 `#FF00FF`。
- 不要把灰白棋盘格画进图里。

### 所有图都要遵守

- 除了指定要写的字，画面里不出现任何文字、字母、数字、水印、签名。
- 不画钞票、筹码、骰盅、扑克牌、老虎机，也不画抽烟喝酒。这是休闲游戏，不能有赌博的样子。
- 不模仿任何现有游戏、动画、品牌的角色或标志，提示词里也不要写它们的名字。
- 不画真人。
- 画面里如果出现麻将牌，只画牌背或空白牌面，牌面的花色由程序贴上去。

## 三、文件结构

```
mahjong-art/
├── tiles/      牌面零件  35 张 PNG
├── scenes/     场景背景  12 张 WebP
├── avatars/    角色头像  20 张 PNG
├── brand/      标题和图标 2 张 PNG
├── modes/      玩法插图  8 张 PNG
├── words/      喊牌大字  5 张 PNG
├── textures/   桌布木纹  7 张 WebP
├── badges/     成就奖章  15 张 PNG
├── drift/      飘落物    3 张 PNG
├── manifest.json   每张图用的模型、提示词、日期，以及是否用了字体渲染
├── preview.png     check.py 生成的总览
└── check.py
```

WebP 用质量 90。

## 四、统一的颜色

牌面只用下面几种颜色，都是实色，不要渐变。

| 名称 | 色值 | 用在 |
| --- | --- | --- |
| 墨 | `#1B2440` | 数字一到九、东南西北 |
| 红 | `#C21F30` | 萬、中、红色圆点和竹条 |
| 绿 | `#0B7F47` | 發、绿色圆点和竹条 |
| 蓝 | `#1E3F9E` | 白板、蓝色圆点和竹条 |
| 金 | `#C98A12` | 菊花等少量点缀 |
| 牌底 | `#FBF4E4` | 只供参考，图里不要画底色 |

## 五、牌面零件 `tiles/`（第一批）

**重要：只画零件，不画整张牌。** 程序会把数字和“萬”叠成万子，把圆点排成筒子，把竹条排成条子，再贴到 3D 牌上。所以不要画牌的边框、厚度、阴影和底色。

### 5.1 汉字

透明 PNG，1024×1024。

公共提示词：

```
单个汉字，麻将牌面用字，居中放在正方形画布上，正视图，完全平面。字体是厚重饱满的榜书楷体，像用刀深刻在牌上再填满油漆。横画和竖画一样粗，没有细笔画，没有飞白，没有毛边，笔画末端圆润厚实。笔画之间的空隙清楚，不粘连。单一实色填充，无渐变，无描边，无阴影，无立体效果，无纹理。背景透明，除了这个字什么都没有。字形规范正确，笔画数准确。缩小到 34 像素宽仍能一眼认出。
```

笔画粗细以画布宽度的百分比计，这是硬指标，`check.py` 会量。

| 文件 | 画面内容 |
| --- | --- |
| `num-1.png` | 汉字“一”，墨色 #1B2440。一条粗横，宽占画布 90%，粗 20%，位于画布正中。不要为了撑满画布而放大 |
| `num-2.png` | 汉字“二”，墨色 #1B2440。上横短下横长，每横粗至少 16%，两横之间空隙至少 20% |
| `num-3.png` | 汉字“三”，墨色 #1B2440。三横都要粗，每横至少 13%，空隙均匀，至少 13% |
| `num-4.png` | 汉字“四”，墨色 #1B2440。外框和里面两笔都粗，至少 11%，框内空白清楚 |
| `num-5.png`（定样） | 汉字“五”，墨色 #1B2440。笔画粗至少 11%，字身占画布 90% |
| `num-6.png` | 汉字“六”，墨色 #1B2440。笔画粗至少 12%，上面的点和横分开 |
| `num-7.png` | 汉字“七”，墨色 #1B2440。笔画粗至少 13%，弯钩明显，不能像“匕”或“十” |
| `num-8.png` | 汉字“八”，墨色 #1B2440。左撇右捺都粗，至少 14%，两笔明显分开，不能像“人”或“入” |
| `num-9.png` | 汉字“九”，墨色 #1B2440。笔画粗至少 12%，弯钩明显，不能像“丸”或“力” |
| `wan-trad.png` | 繁体汉字“萬”，红色 #C21F30。草字头清楚，中间的格子不能糊死。笔画粗约 6%，字形略扁，占画布 94% |
| `wan-simp.png` | 简体汉字“万”，红色 #C21F30。只有三笔，粗至少 13%，不能像“方” |
| `wind-east.png` | 繁体汉字“東”，墨色 #1B2440。笔画粗约 8%，占画布 94%，中间是“日”形，不能写成“束”或“柬” |
| `wind-south.png` | 汉字“南”，墨色 #1B2440。笔画粗约 8%，占画布 94% |
| `wind-west.png` | 汉字“西”，墨色 #1B2440。笔画粗约 10%，占画布 94%，不能写成“酉” |
| `wind-north.png` | 汉字“北”，墨色 #1B2440。笔画粗约 11%，占画布 94%，左右两半分开，不能写成“比” |
| `dragon-red.png` | 汉字“中”，红色 #C21F30。笔画粗约 13%，中竖上下出头，占画布 94% |
| `dragon-green.png` | 繁体汉字“發”，绿色 #0B7F47。笔画粗约 6%，占画布 94%，结构清楚不粘连 |

“萬”和“万”两个版本都要，我会在真实大小下比较后再决定用哪个。

### 5.2 图案

透明 PNG。

公共提示词：

```
麻将牌面上的图案零件，正视图，完全平面，像刻在牌上再填满油漆。形状简单、粗壮、饱满，轮廓清楚，没有细线，最细的部分也要看得见。只用实色，无渐变，无阴影，无立体效果，无纹理。背景透明，居中，除了这个图案什么都没有，没有文字，没有牌的边框。缩小到 34 像素宽仍能一眼认出。
```

| 文件 | 尺寸 | 画面内容 |
| --- | --- | --- |
| `dragon-white.png` | 768×1024 | 白板的方框：蓝色 #1E3F9E 竖长方形粗边框，框粗占宽度 11%，四角有简单的回纹转角，框内完全空白 |
| `dot-1.png` | 1024×1024 | 一筒的大圆饼：外圈绿色 #0B7F47 粗圆环，中间一朵八瓣红花 #C21F30，花心是蓝色 #1E3F9E 实心圆。三层之间留清楚的空隙，占画布 96% |
| `dot-green.png` | 1024×1024 | 小圆饼：绿色 #0B7F47 粗圆环，环粗占直径 20%，中心一个实心圆点，直径占 34%，圆环和圆点之间镂空。占画布 96% |
| `dot-blue.png` | 1024×1024 | 用脚本把 `dot-green.png` 换成蓝色 #1E3F9E，形状完全相同，不要重新生成 |
| `dot-red.png` | 1024×1024 | 用脚本把 `dot-green.png` 换成红色 #C21F30，形状完全相同，不要重新生成 |
| `bam-1.png` | 768×1024 | 一条的小鸟：一只站立的孔雀，侧面，胖胖的水滴形身体，绿色 #0B7F47 为主，头和翅膀蓝色 #1E3F9E，冠羽、嘴和脚红色 #C21F30，尾羽展开三根，末端各有一个大圆点。轮廓简洁，大色块，占画布 94% |
| `bam-green.png` | 384×1024 | 一根竖直的竹条：绿色 #0B7F47，上下两节，中间一道明显的竹节向两侧凸出，两端圆润，每节中间一条短的镂空高光。粗壮，宽高比约 1 比 2.8，占画布高度 98% |
| `bam-blue.png` | 384×1024 | 用脚本把 `bam-green.png` 换成蓝色 #1E3F9E，不要重新生成 |
| `bam-red.png` | 384×1024 | 用脚本把 `bam-green.png` 换成红色 #C21F30，不要重新生成 |
| `flower-spring.png` | 1024×1024 | 春：一枝桃花，粗枝墨色 #1B2440，三朵五瓣红花 #C21F30，两片绿叶 #0B7F47 |
| `flower-summer.png` | 1024×1024 | 夏：一朵正面盛开的荷花，红色 #C21F30 花瓣，花瓣之间留白缝，下面一片绿荷叶 #0B7F47 |
| `flower-autumn.png` | 1024×1024 | 秋：一片大枫叶，红色 #C21F30，叶脉镂空 |
| `flower-winter.png` | 1024×1024 | 冬：一片六角雪花，蓝色 #1E3F9E，枝杈粗壮 |
| `flower-plum.png` | 1024×1024 | 梅：一朵正面的五瓣梅花，红色 #C21F30，花心金色 #C98A12，花蕊用粗短线 |
| `flower-orchid.png` | 1024×1024 | 兰：一丛兰草，绿色 #0B7F47 宽叶片向两侧弯垂，中间一朵蓝色 #1E3F9E 兰花 |
| `flower-bamboo.png` | 1024×1024 | 竹：两根粗竹竿和几片大竹叶，绿色 #0B7F47，竹节镂空 |
| `flower-chrysanthemum.png` | 1024×1024 | 菊：一朵正面的菊花，金色 #C98A12 粗花瓣分两层，花心绿色 #0B7F47 |
| `back.png` | 768×1024 | 牌背暗纹：对称的祥云和回纹组成的竖长方形纹样，只用纯黑色，线条粗细均匀，占画布 90%。程序会按场景给它上色 |

八张花牌不要写“春夏秋冬”等字，字由程序加。

## 六、场景背景 `scenes/`（第一批）

每个场景两张构图：`-wide` 横版 2048×1280，用于电脑；`-tall` 竖版 1152×2048，用于手机。竖版要重新构图，不要从横版裁。不透明 WebP。

**构图很重要。** 画面中间和下半部会被一张 3D 牌桌盖住，上方压着按钮和文字：

- 横版：看点放在上方 40%，以及左右两侧各 20%。
- 竖版：看点放在上方 35%，以及左右边缘。
- 其余区域是安静的过渡，如雾、水面、墙面、地面，不放重要的东西。
- 上方中间不要有大片纯白或很碎的高对比细节，那里会叠浅色标题。

公共提示词：

```
中式休闲手机游戏的场景背景，精致的手绘插画，介于绘本和 2.5D 游戏美术之间。大块面清楚，光影柔和有层次，有前景、中景、远景三层空间，远处略微虚化。平视视角，画面安静，适合长时间看。主要景物集中在画面上方和左右两侧，中央和下半部是干净的过渡区域。没有人物，没有动物，没有桌子，没有麻将牌，没有任何文字、招牌字、对联字。色彩统一协调，边缘没有黑框和暗角。
```

| 文件 | 画面内容 |
| --- | --- |
| `tea-wide.webp`、`tea-tall.webp`（定样） | 茶馆：夜晚的老茶馆室内，深枣红色木墙，正中一扇大木格窗，窗外是月光下的远山。两侧各有一扇雕花木屏风，左右各挂一盏暖红灯笼，边上的木架摆着茶罐和茶壶。主色 #5B2229 到 #2A0E14，暖光点缀，整体偏暗 |
| `bamboo-wide.webp`、`bamboo-tall.webp` | 竹林：清晨的竹林，左右两侧是近处的粗竹竿和下垂的竹叶，中间是层层淡绿的薄雾，远处有山影，斜射的晨光穿过竹叶。主色 #E8F3DC 到 #5C8F74，清新明亮 |
| `festival-wide.webp`、`festival-tall.webp` | 新春：除夕夜的庭院，红墙和飞檐，上方挂着高低错落的圆灯笼，两侧有红梅枝和剪纸窗花，远处夜空有柔和的烟花。灯笼和窗花上没有字。主色 #C33A2F 到 #5A0F1A，金色点缀 |
| `snow-wide.webp`、`snow-tall.webp` | 雪夜：月夜下的雪山和松林，左右两侧是压着厚雪的松树，远处山坳里一座亮着暖窗的小屋，中间是平整的雪地和薄雾。主色 #4C5F7A 到 #D3DBE4，冷静，一点暖光 |
| `peach-wide.webp`、`peach-tall.webp` | 桃园：春天的桃花山谷，左右两侧伸进盛开的桃花枝，远处层叠的淡紫色山峦和一轮淡淡的朝阳，山间一条小溪，几片花瓣飘落。主色 #FFE1DF 到 #A9CBBD。这是大厅的背景，横版左上方宽 55%、高 25% 的区域要特别干净，标题放在那里 |
| `lotus-wide.webp`、`lotus-tall.webp` | 荷塘：黄昏的荷塘，左右两侧是近处的大荷叶和粉色荷花，水面映着橙粉色的晚霞，远处有曲桥和小亭的剪影，零星几点萤火。主色 #F3B99A 到 #164652 |

## 七、角色头像 `avatars/`（第二批）

五个角色，每个四种表情，透明 PNG，512×512。

**先做五张 `-idle` 定样，再以它为参考图改表情。** 同一角色的四张图里，姿势、大小、位置、配色、服饰都不变，只改眼睛、眉毛、嘴和少量小动作，因为游戏里会直接切换。

公共提示词：

```
休闲麻将游戏的动物牌友头像，半身，正面略侧，头占画面三分之二，胸口以上。圆润可爱但不幼稚，造型简洁，深褐色粗轮廓线，柔和的两层明暗，毛发用大块面表现，不画细毛。五官大而清楚，缩小到 40 像素仍能看清表情。透明背景，没有底圆，没有文字，没有投影。原创角色，不像任何已有的动画或游戏形象。
```

角色：

| 前缀 | 角色 |
| --- | --- |
| `cat-` | 小衡，三花猫，白底，左耳黑褐色，右脸橘色。戴红色项圈和一个金铃铛。性格沉稳，会算计。放在底色 #E2A13C 上 |
| `rabbit-` | 阿飞，白兔，一只耳朵竖着，一只折下来。额头系蓝色运动头巾，头巾上有一颗金色圆扣。性格急，动作快。放在底色 #5AA7C9 上 |
| `panda-` | 慢慢，熊猫，脸圆圆的，嘴边叼着一小枝带叶的竹子，穿浅绿色对襟小褂。性格慢悠悠。放在底色 #7FB06A 上 |
| `turtle-` | 石头，绿色乌龟，背后露出褐色龟壳，壳上有简单的六边形花纹，戴一副小圆眼镜。性格谨慎。放在底色 #C97B63 上 |
| `tiger-` | 玩家自己，小老虎，橘色，额头三道横纹，戴红色围巾。性格开朗。放在底色 #B9476A 上 |

表情，每个角色都要这四张：

| 后缀 | 表情 |
| --- | --- |
| `idle.png` | 平静，眼睛睁开看着前方，微微带笑 |
| `think.png` | 思考，眼睛看向右上方，一边眉毛抬高，嘴抿着，一只手托着下巴 |
| `happy.png` | 赢了，眼睛笑成弯弧，张嘴大笑，脸颊泛红 |
| `sad.png` | 输了，眼睛紧闭成大于号和小于号的形状，嘴角向下，额头一滴汗 |

文件名是前缀加后缀，例如 `cat-idle.png`、`tiger-sad.png`。

## 八、标题和图标 `brand/`（第二批）

| 文件 | 尺寸 | 完整提示词 |
| --- | --- | --- |
| `logo.png` | 1536×576，透明 | 游戏标题美术字，横排四个简体汉字“雀思麻将”，字形规范正确。厚重有力的毛笔书法风格，笔画粗，象牙白字面带柔和高光，下面有深红褐色的立体厚度，像玉石雕成。“雀”字右上角停着一只小小的金色麻雀，不遮挡笔画。左右四边留少量空白，透明背景，没有其他文字和装饰，深色和浅色背景上都清楚 |
| `icon.png` | 1024×1024，不透明 | 手机应用图标，正方形铺满，不要圆角，不要边框。深青绿色 #2A6D64 背景带柔和光晕，正中一块略微倾斜的立体麻将牌，象牙色牌面，翠绿色牌背，牌面上一个又粗又大的红色汉字“中”，牌角上停着一只圆滚滚的小麻雀。造型简单，缩小到 48 像素仍然清楚，除了“中”没有其他文字 |

## 九、玩法插图 `modes/`（第二批）

大厅八张玩法卡片上的插图。透明 PNG，512×512。

公共提示词：

```
休闲游戏大厅的玩法插图，单个主体，居中，像一件精致的小摆件，三分之四俯视角度。圆润厚实的 3D 卡通质感，柔和的左上方光源，色彩饱满，轮廓清楚，细节少而大。缩小到 90 像素仍能认出。透明背景，没有底座，没有大面积投影，没有文字。出现的麻将牌只露出牌背或空白牌面。
```

| 文件 | 画面内容 | 要衬得住的底色 |
| --- | --- | --- |
| `classic.png`（定样） | 大众麻将：一只青花盖碗茶，旁边靠着两块空白的象牙色麻将牌，茶碗上飘起一缕热气 | `#661B2C` |
| `sichuan.png` | 血战到底：一口冒着热气的小铜火锅，红汤里浮着辣椒和花椒，锅边立着三块空白麻将牌 | `#1F6B4C` |
| `hongzhong.png` | 红中癞子：一只胖乎乎的红色喜鹊站在一块空白麻将牌上，牌面发出金光，周围几颗小星星 | `#7D1822` |
| `duel.png` | 二人麻将：两把打开的折扇交叉在一起，一把红一把蓝，扇面只有简单的云纹 | `#3F5570` |
| `triple.png` | 三张收：一个长条木牌槽，里面并排立着三块空白麻将牌，中间那块刚落下，带一圈光 | `#1D6A76` |
| `link.png` | 连连看：左上和右下各一块空白麻将牌，中间用一条拐两个直角的薄荷绿光线连起来 | `#7D1822` |
| `shanghai.png` | 叠叠消：二十来块麻将牌叠成一座三层小山，只见象牙色的侧面和粉色牌背，山顶落着一朵桃花 | `#2A6D64` |
| `school.png` | 牌理学堂：一本摊开的线装书，书页空白，旁边一支毛笔和一盏小油灯 | `#661B2C` |

## 十、喊牌大字 `words/`（第二批）

有人吃碰杠胡时，在桌面上弹出的大字。透明 PNG，单字 1024×1024，“自摸”1536×1024。

公共提示词：

```
麻将游戏里弹出的特效美术字，厚重有力的毛笔书法，笔画粗，起笔收笔有气势，字形规范正确。字面从象牙白过渡到浅金，外面一圈深红褐色粗描边，再外面一层柔和的光。透明背景，居中，占画布 88%。除了这个字没有其他文字，没有人物。在任何颜色的桌面上都清楚。
```

| 文件 | 画面内容 |
| --- | --- |
| `chi.png` | 汉字“吃”，外层光是橙黄色，周围少量飞溅的墨点 |
| `peng.png` | 汉字“碰”，外层光是薄荷绿色，周围有撞击的短线 |
| `gang.png` | 汉字“杠”，外层光是紫色，周围有闪电一样的短线 |
| `hu.png`（定样） | 汉字“胡”，外层光是红金色，周围有绽开的烟花 |
| `zimo.png` | 两个汉字“自摸”，横排，外层光是红金色，周围有绽开的烟花和祥云 |

## 十一、桌布和木纹 `textures/`（第三批）

1024×1024 WebP，**四方无缝**：左右相接、上下相接都看不出接缝。模型画不出真正的无缝图时，用脚本把图平移半幅再修补中间的接缝。

桌布公共提示词：

```
无缝平铺的织物纹理，正上方俯视，均匀的漫射光，没有光斑和暗角。细腻的绒布质地，上面有很淡的提花暗纹。只有灰色，平均亮度是中灰 #808080，暗纹和底子的明暗差不超过 8%。图案大小均匀，没有文字，没有边框。
```

| 文件 | 画面内容 |
| --- | --- |
| `cloth-tea.webp`（定样） | 暗纹是连续的回纹 |
| `cloth-bamboo.webp` | 暗纹是散落的竹叶 |
| `cloth-festival.webp` | 暗纹是祥云 |
| `cloth-snow.webp` | 暗纹是冰裂纹 |
| `cloth-peach.webp` | 暗纹是五瓣桃花 |
| `cloth-lotus.webp` | 暗纹是层叠的水波 |
| `wood.webp` | 不用上面的公共提示词。完整提示词：无缝平铺的打蜡胡桃木纹理，正上方俯视，木纹水平走向，细密自然，没有节疤，没有拼缝，均匀的漫射光，中等棕色 #7A5236，明暗差不大，没有文字 |

## 十二、奖章和飘落物（第三批）

### 12.1 成就奖章 `badges/`

透明 PNG，256×256。先做一枚空白奖章定样，再在同一枚奖章上换中间的图案。

公共提示词：

```
游戏成就奖章，正面，圆形金色奖章，边缘一圈简洁的回纹浮雕，底面是深红色珐琅，中间是一个象牙色和金色的浮雕图案。3D 卡通质感，柔和的左上方光源，图案大而简单，缩小到 46 像素仍能认出。透明背景，没有丝带，没有文字，没有数字。
```

| 文件 | 成就 | 中间的图案 |
| --- | --- | --- |
| `first-win.png`（定样） | 开张大吉 | 一挂鞭炮 |
| `champion.png` | 独占鳌头 | 鳌鱼跃出浪花 |
| `hundred-rounds.png` | 百战牌手 | 两块交叉的空白麻将牌 |
| `four-modes.png` | 四方通吃 | 指向四方的罗盘 |
| `pure-suit.png` | 满堂红 | 一轮红日和祥云 |
| `max-fan.png` | 大满贯 | 一座多层宝塔 |
| `blood-first.png` | 拔得头筹 | 一面迎风的令旗 |
| `birds.png` | 百鸟朝凤 | 一只展翅的凤凰 |
| `collector.png` | 番种收藏家 | 一只打开的多格木匣 |
| `shanghai.png` | 拆山行家 | 一座山和一把小锤 |
| `triple.png` | 收牌高手 | 三块并排的空白麻将牌 |
| `combo.png` | 火眼金睛 | 一只带火焰的眼睛 |
| `link.png` | 连线大师 | 一个中国结 |
| `daily.png` | 日日有牌 | 太阳和月亮合成的圆 |
| `quiz.png` | 对答如流 | 毛笔和书卷 |

### 12.2 飘落物 `drift/`

透明 PNG，256×256。

公共提示词：

```
单个飘落的小物件，正视图，居中，占画布 90%。形状简单清楚，柔和的手绘质感，浅色，边缘干净。透明背景，没有投影，没有文字。
```

| 文件 | 画面内容 |
| --- | --- |
| `petal.png` | 一片微微卷曲的桃花花瓣，浅粉色，根部略深 |
| `leaf.png` | 一片细长的竹叶，嫩绿色，中间一条浅色叶脉 |
| `paper.png` | 一小片卷曲的金色纸屑，带一点反光 |

## 十三、自检脚本 `check.py`

需要 `pip install pillow`。放在 `mahjong-art/` 里运行 `python check.py`，只查某一批就加批次号，如 `python check.py 1`。它检查文件是否齐全、尺寸、透明背景、笔画粗细、是否无缝，并把万子和字牌拼成真实大小的预览。它认不出错别字，字要靠眼睛看。

```python
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageStat

ROOT = Path(__file__).resolve().parent
GEN = {}  # 文件 -> (批次, 尺寸, 类型)
def add(batch, folder, names, size, kind, ext='png'):
    for n in names.split():
        GEN[f'{folder}/{n}.{ext}'] = (batch, size, kind)

# 笔画粗细下限，占画布宽度的百分比（比提示词里的要求略松）
STROKE = {'num-1': 10, 'num-2': 12, 'num-3': 10, 'num-4': 8, 'num-5': 8, 'num-6': 9, 'num-7': 9, 'num-8': 9, 'num-9': 9,
          'wan-trad': 4, 'wan-simp': 9, 'wind-east': 5, 'wind-south': 5, 'wind-west': 6, 'wind-north': 8, 'dragon-red': 9, 'dragon-green': 4}
SCENES = 'tea bamboo festival snow peach lotus'
add(1, 'tiles', ' '.join(STROKE), (1024, 1024), 'tile')
add(1, 'tiles', 'dot-1 dot-green dot-blue dot-red flower-spring flower-summer flower-autumn flower-winter flower-plum flower-orchid flower-bamboo flower-chrysanthemum', (1024, 1024), 'tile')
add(1, 'tiles', 'dragon-white bam-1 back', (768, 1024), 'tile')
add(1, 'tiles', 'bam-green bam-blue bam-red', (384, 1024), 'tile')
add(1, 'scenes', ' '.join(s + '-wide' for s in SCENES.split()), (2048, 1280), 'full', 'webp')
add(1, 'scenes', ' '.join(s + '-tall' for s in SCENES.split()), (1152, 2048), 'full', 'webp')
add(2, 'avatars', ' '.join(f'{a}-{m}' for a in 'cat rabbit panda turtle tiger'.split() for m in 'idle think happy sad'.split()), (512, 512), 'cut')
add(2, 'brand', 'logo', (1536, 576), 'cut')
add(2, 'brand', 'icon', (1024, 1024), 'full')
add(2, 'modes', 'classic sichuan hongzhong duel triple link shanghai school', (512, 512), 'cut')
add(2, 'words', 'chi peng gang hu', (1024, 1024), 'cut')
add(2, 'words', 'zimo', (1536, 1024), 'cut')
add(3, 'textures', ' '.join('cloth-' + s for s in SCENES.split()) + ' wood', (1024, 1024), 'seamless', 'webp')
add(3, 'badges', 'first-win champion hundred-rounds four-modes pure-suit max-fan blood-first birds collector shanghai triple combo link daily quiz', (256, 256), 'cut')
add(3, 'drift', 'petal leaf paper', (256, 256), 'cut')

def cutout(im):
    """返回带透明通道的图；白底图按亮度换算出透明度"""
    im = im.convert('RGBA')
    if im.getchannel('A').getextrema()[0] < 250:
        return im
    darkest = ImageChops.darker(ImageChops.darker(*im.split()[:2]), im.split()[2])
    alpha = darkest.point(lambda v: max(0, min(255, int((255 - v) * 1.35))))
    im.putalpha(alpha)
    return im

def corners(ch):
    w, h = ch.size
    return [ch.getpixel(p) for p in ((2, 2), (w - 3, 2), (2, h - 3), (w - 3, h - 3))]

def thick_share(alpha, percent):
    """笔画里粗细达到 percent 的部分占多少"""
    a = alpha.resize((256, 256), Image.LANCZOS).point(lambda v: 255 if v > 127 else 0)
    k = max(3, int(256 * percent / 100) // 2 * 2 - 1)
    pad = Image.new('L', (256 + 2 * k, 256 + 2 * k)); pad.paste(a, (k, k))
    opened = pad.filter(ImageFilter.MinFilter(k)).filter(ImageFilter.MaxFilter(k))
    return ImageStat.Stat(opened).sum[0] / max(1, ImageStat.Stat(a).sum[0])

def seam(im):
    """接缝处的跳变是图内相邻像素跳变的几倍"""
    im = im.convert('L'); w, h = im.size
    def gap(img, n):
        diff = lambda a, b: ImageStat.Stat(ImageChops.difference(img.crop((a, 0, a + 1, img.height)), img.crop((b, 0, b + 1, img.height)))).mean[0]
        inside = sum(diff(x, x + 1) for x in range(8, n - 8, 16)) / len(range(8, n - 8, 16))
        return diff(0, n - 1) / max(0.6, inside)
    return max(gap(im, w), gap(im.transpose(Image.Transpose.ROTATE_90), h))

def check(name, size, kind):
    im = Image.open(ROOT / name); bad = []
    if im.size != size: bad.append(f'尺寸是 {im.width}×{im.height}，应为 {size[0]}×{size[1]}')
    if kind in ('full', 'seamless'):
        if im.convert('RGBA').getchannel('A').getextrema()[0] < 255: bad.append('不该有透明区域')
        if kind == 'seamless' and seam(im) > 2.5: bad.append(f'有接缝，跳变是图内的 {seam(im):.1f} 倍')
        return bad
    if kind == 'cut' and im.convert('RGBA').getchannel('A').getextrema()[0] > 5: return bad + ['没有透明背景']
    alpha = cutout(im).getchannel('A')
    if max(corners(alpha)) > 12: bad.append('四角不干净，背景没去掉')
    box = alpha.point(lambda v: 255 if v > 40 else 0).getbbox()
    if not box: return bad + ['是空图']
    if max((box[2] - box[0]) / im.width, (box[3] - box[1]) / im.height) < 0.75: bad.append('主体太小，没撑到画布的 75%')
    stem = Path(name).stem
    if name.startswith('tiles/') and stem in STROKE:
        share = thick_share(alpha, STROKE[stem])
        if share < 0.7: bad.append(f'笔画太细：只有 {share:.0%} 的笔画达到画布宽度的 {STROKE[stem]}%')
    return bad

def preview():
    """真实大小的牌：每行依次是 22、34、48、96 像素宽"""
    get = lambda n: cutout(Image.open(ROOT / f'tiles/{n}.png')) if (ROOT / f'tiles/{n}.png').exists() else None
    faces = [[(f'num-{i}', .5, .27, .80), (w, .5, .73, .84)] for w in ('wan-trad', 'wan-simp') for i in range(1, 10)]
    faces += [[(n, .5, .5, .86)] for n in 'wind-east wind-south wind-west wind-north dragon-red dragon-green dragon-white dot-1 bam-1'.split()]
    big = []
    for parts in faces:
        tile = Image.new('RGBA', (360, 480), '#FBF4E4')
        for n, x, y, s in parts:
            art = get(n)
            if not art: continue
            w = int(360 * s); h = int(w * art.height / art.width)
            if len(parts) == 2: h = int(h * .72)  # 万子上下两个字，略压扁
            if h > 450: w, h = int(w * 450 / h), 450
            tile.alpha_composite(art.resize((w, h), Image.LANCZOS), (int(360 * x - w / 2), int(480 * y - h / 2)))
        big.append(tile)
    sheet = Image.new('RGB', (9 * 106 + 20, 3 * 296 + 10), '#1F6B4C'); y = 10
    for r in range(3):
        for w in (22, 34, 48, 96):
            for i, t in enumerate(big[r * 9:r * 9 + 9]):
                sheet.paste(t.resize((w, w * 4 // 3), Image.LANCZOS).convert('RGB'), (10 + i * (w + 8), y))
            y += w * 4 // 3 + 6
        y = 10 + (r + 1) * 296
    sheet.save(ROOT / 'preview.png')

only = {int(a) for a in sys.argv[1:]} or {1, 2, 3}
want = {n: v for n, v in GEN.items() if v[0] in only}
missing = [n for n in want if not (ROOT / n).exists()]
failed = 0
for n, (_, size, kind) in want.items():
    if n in missing: continue
    for problem in check(n, size, kind):
        failed += 1; print(f'不合格  {n}：{problem}')
extra = [str(p.relative_to(ROOT)) for p in ROOT.glob('*/*') if p.is_file() and p.relative_to(ROOT).as_posix() not in GEN]
for n in missing: print(f'缺少    {n}')
for n in extra: print(f'多余    {n}')
if 1 in only: preview(); print('已生成 preview.png，请打开检查每个字有没有写错')
print(f'应有 {len(want)} 张，缺 {len(missing)} 张，不合格 {failed} 处')
sys.exit(bool(missing or failed))
```

## 十四、写给人看的说明

- 把这份文档发给 Codex，说“按这份文档生成第一批素材，自检通过后打包”。先看第一批的效果，满意了再做后两批，免得整套风格不对要重来。
- 交回来之前，请你亲自看一眼 `preview.png` 里的字有没有写错。
- 这些不需要生成，继续由代码绘制，因为矢量图更清楚，还能随场景变色：返回和设置等小图标、按钮、星星、连线、牌桌罗盘、碎片和雪花。
- 生成的图能不能商用，以所用工具当时的服务条款为准。`manifest.json` 请留好，将来做版权登记或上架审核时可能用得到。
