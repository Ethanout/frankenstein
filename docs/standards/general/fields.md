# 字段

在本规范中，**字段**指围绕同一类对象或同一种用途组织起来的一组数据和资源。

例如，与玩家相关的等级分数、升级函数和升级进度，都可以归入 `player` 字段：

```text
score @s demo.player.level           玩家等级（实体分数）
function demo:player/level_up        升级函数
advancement demo:player/level_up     升级进度
```

上面三处名称中的 `player` 都代表同一个字段，后面的 `level` 和 `level_up` 则是该字段下的数据项或资源名。当字段体现在函数目录中（即 `function/player/` 文件夹）时，这个文件夹也称为 `player` **类**。

## 有字段和没有字段

字段不一定包含函数，也可以只包含其他类型的资源或数据。例如：

```text
context_int_provider/math/    math 字段（仅包含数值提供器）
predicate/player/             player 字段
loot_table/item/              item 字段
function/player/              player 类，属于 player 字段
```

属于某个字段的变量，在去掉模块名前缀后，名称以完整的字段名开头。如果变量保存的就是该字段本身的值，也可以直接使用字段名：

```text
score player.level demo       player 字段下的 level 数据项
score player demo             player 字段自身的值
```

如果一个变量或函数不属于任何具体字段，则直接放在模块根层级下：
- **通用变量**：不属于任何字段的假玩家变量，例如 `result`、`time`、`__id__`。一旦某个名称已经作为字段名使用，就不能再用作通用变量名。
- **根函数**：不属于任何类的函数，直接放在命名空间的 `function/` 根目录下，例如 `demo:__load__`、`demo:__tick__`。

项目中的字段名称及其用途应当在字段文档中集中说明。

## 属性和从属

**属性**是字段中的一项数据。**从属**表示一个字段归另一个字段管理。两者都用点号连接。

```text
role.wizard           从属    法师是角色中的一种职业
role.wizard.bullet    从属    子弹由法师发射
role.wizard.level     属性    法师的等级
```

法师和子弹各有自己的数据和方法，所以 `role.wizard` 是 `role` 的**子字段**，`role.wizard.bullet` 又是 `role.wizard` 的子字段。等级只记录一个数值，直接用属性 `level` 表示。

字段的从属关系决定[类的调用范围](../backend/hard/functions.md#类的从属关系)。实体的身份由实际添加的 [tag](../frontend/entity-tags.md) 标明。例如，子弹只需用 `demo.role.wizard.bullet` 标明身份，`@e[tag=demo.role.wizard]` 就只会选中法师。

同一字段下，子字段和属性不能重名。例如，`role.knight` 已经表示骑士，记录骑士数量时就要另取一个名称。

```text
role.knight          骑士（role 的子字段）
role.knight_count    骑士数量（role 的属性）
```

拆分子类时，应控制类数量：没有被多个类引用的子类，优先收归为调用方方法的中间过程（或调用方类的私有方法），详见[函数 · 避免子类膨胀](../backend/hard/functions.md#避免子类膨胀)。

## 数据由字段的方法管理

一个字段的数据应当由该字段自己的方法负责维护。其他字段需要使用这些数据时，应按照接口说明准备好输入、调用该字段的方法，再读取返回结果：

```mcfunction
#> demo:other_class/method
data modify storage demo:io player.exp set value 100
function demo:player/add_exp
```

如果某些数据允许外部直接读写，也应在接口文档中明确说明。

## 不同写法不能撞名

Minecraft 中不同位置使用的分隔符不同（资源 ID 使用 `:` 和 `/`，记分板和实体 tag 使用 `.`）。本规范要求：**把名称中的 `:` 和 `/` 统一替换成 `.` 之后，代表不同含义或不同归属的名称不能重名。**

例如下面两个资源 ID：

```text
demo:player/method    → 换算为点号后是 demo.player.method（模块为 demo，字段为 player）
demo.player:method    → 换算为点号后也是 demo.player.method（模块为 demo.player）
```

由于换算后完全相同，这两者会发生冲突，必须修改其中一个的名称。由资源位置构造实体 tag 时也遵循同样的换算规则。

唯一例外是：**同属一件事情的不同类型资源可以同名**。例如进度 `demo:player/hurt` 与它配套的函数标签 `#demo:player/hurt` 表示同一个事件的不同部分，允许使用相同的 ID。

## 同一数据换位置保存

同一项数据在概念上的全名是 `模块.字段.项`（例如 `demo.player.level`）。当它存放在不同位置时，根据所在位置是否已经包含模块名，按以下方式书写：

```text
score @s demo.player.level                  实体分数（记分板名写出完整全名）
entity @s data.demo.player.level            实体 NBT（在 data 下写出完整全名）
score player.level demo                     假玩家分数（记分板名已是 demo，假名从字段开始）
storage demo:data player.level              本模块 storage（ID 已含 demo，路径从字段开始）
storage other:data cache.demo.player.level  其他包的 storage（在已有路径后接上完整全名）
```

总结来说：
1. 如果记分板名或本模块的 `storage` ID 中已经包含了模块名 `demo`，内部路径直接从字段名 `player.level` 开始写。
2. 如果存放在实体 NBT 或其他包的 `storage` 中，则在目标路径下写出完整的 `demo.player.level`。

同一项数据换到其他位置保存时，应当保持含义一致。如果数据类型、单位或缩放倍率发生了变化，需要在文档中写明换算和取整方式（例如 NBT 中的速度 `1.25` 存入记分板时放大为整数 `1250`，并注明 `实际值 = 分数 / 1000`）。

## 占位符

文档中描述命名格式时使用以下占位符：

| 占位符 | 含义 | 示例 |
| --- | --- | --- |
| `<module>` | 命名空间（模块名） | `demo` |
| `<class>` | 完整字段名，包含上级字段 | `player`、`role.knight` |
| `<name>` | 具体的数据项或资源名称 | `level`、`level_up` |

---

严格条文：[S2、S3、S5、S6、S10、N4、N38](../reference/rules.md)
