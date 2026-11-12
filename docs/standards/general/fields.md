# 字段

字段是一组围绕同一类对象或同一种用途组织的数据和资源。例如，玩家等级、升级方法和升级进度都可以归入 `player` 字段：

```text
score @s demo.player.level           玩家等级
function demo:player/level_up        升级方法
advancement demo:player/level_up     升级进度
```

这里的 `player` 都表示同一个字段，`level`、`level_up` 是其中的数据项或资源名。函数放在 `function/player/` 中，这个文件夹称为 `player` 类。

## 有字段和没有字段

字段可以只包含数据或其他资源，不一定有函数。例如：

```text
context_int_provider/math/    math 字段
predicate/player/             player 字段
loot_table/item/              item 字段
function/player/              player 类，属于 player 字段
```

有字段归属的变量，除去模块名前缀后，名称以完整字段名开头。保存字段自身的值时，可以直接使用字段名：

```text
score player.level demo    player 的 level 数据项
score player demo          player 自身的值
```

字段的名称和用途在字段文档中说明。没有字段归属的变量称为通用变量，如 `result`、`time`、`__id__`；名称已用于字段时，就不能再用作通用变量。没有字段归属的函数放在命名空间根目录，如 `demo:__load__`。

## 属性和继承

点号可以表示属性或继承：

```text
pos.x           属性：位置的 x 分量
role.knight     继承：骑士是一种角色
```

对象的一部分数据用属性表示，更具体的类型用继承表示。字段文档写明完整字段名和各部分的关系，如 `role.knight.level` 中，字段是 `role.knight`，属性是 `level`。字段的进一步划分也称为子字段，如 `item.tool`，它表示属性还是继承，由字段文档说明。

同一字段下，一个名称只能表示其中一种关系。例如，`role.knight` 已表示骑士类型时，骑士数量应另取名称：

```text
role.knight          骑士类型
role.knight_count    骑士数量
```

## 数据由字段的方法管理

字段的接口数据由它自己的方法维护。其他字段按接口说明准备输入、调用方法并读取结果。例如：

```mcfunction
#> demo:other_class/method
data modify storage demo:io player.exp set value 100
function demo:player/add_exp
```

接口也可以约定哪些数据允许调用者直接读写。

## 不同写法不能撞名

把名称中的 `:`、`/` 换成点号后，含义或归属不同的名称不能重名。例如：

```text
demo:player/method    → demo.player.method
demo.player:method    → demo.player.method
```

这两项的命名空间分别是 `demo`、`demo.player`。要表示不同归属，就必须另取名称。实体 tag 也使用这种转换方式。

不同类型的资源可以同名，表示同一件事的不同部分，如进度 `demo:player/hurt` 和函数标签 `#demo:player/hurt`。

## 同一数据换位置保存

数据按用途选择存放位置，名称保留 `模块.字段.项`。记分板名或本模块的角色 storage ID 已经写出模块名时，数据名从字段开始：

```text
score @s demo.player.level                  实体分数
entity @s data.demo.player.level            实体 NBT
score player.level demo                     假玩家分数
storage demo:data player.level              本模块的角色 storage
storage other:data cache.demo.player.level  其他位置，接在已有路径后
```

放在其他位置时，把完整名称接在已有路径之后；没有已有路径时，从模块名开始。长期数据通常选一种形式保存，方法的输入位置由接口约定。

同一数据改存到其他位置后，含义应保持一致；类型、单位或倍率变化时，写明换算和取整方式。例如，NBT 中的速度 `1.25` 可以用分数 `1250` 表示，约定 `实际值 = 分数 / 1000`。

## 占位符

| 写法 | 含义 | 例子 |
| --- | --- | --- |
| `<module>` | 命名空间 | `demo` |
| `<class>` | 完整字段名 | `player`、`role.knight` |
| `<name>` | 数据项或资源名 | `level`、`level_up` |

---

严格条文：[S2、S3、S5、S6、S10、N4](../reference/rules.md)
