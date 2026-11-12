# 字段

字段是一组围绕同一类对象或同一种用途组织的数据和资源。

例如，把玩家的等级、升级方法和升级进度归入 `player` 字段：

```text
score @s demo.player.level           玩家等级
function demo:player/level_up        升级方法
advancement demo:player/level_up     升级进度
```

这三项名称中的 `player` 都表示同一个字段。`level` 和 `level_up` 则是其中的数据项或资源名。

其中的函数放在 `function/player/` 文件夹中，这个文件夹称为 `player` 类。类是字段中组织函数的部分，见[函数 · 类](../backend/hard/functions.md#类字段)。

## 有字段和没有字段

各资源类型目录下都可以建立字段文件夹。例如：

```text
context_int_provider/math/    math 字段
predicate/player/             player 字段
loot_table/item/              item 字段
function/player/              player 类，属于 player 字段
```

字段也可以只包含谓词、战利品表等资源。

变量属于哪个字段，由它的用途和字段组织确定。例如，下面两个变量都属于 `my_class` 字段：

```text
score my_class.level demo    my_class 的 level 数据项
score my_class demo          my_class 自身的值
```

变量 `x`、`y`、`z` 也可以分别表示对应字段自身的值。没有字段归属的变量是通用变量，例如 `result`、`time` 和用于跨 tick 保存的 `__id__`。

没有字段归属的函数放在命名空间根目录，如 `demo:__load__`、`demo:__tick__`。

## 属性和继承

点号可以表示属性或继承。如：

```text
pos.x           属性。位置的 x 分量
my_class.sub    继承。sub 是一种 my_class
```

描述对象的一部分数据时，用属性；描述一种更具体的对象类型时，用继承。字段文档需要说明完整字段名，以及各部分表示属性还是继承。例如，`my_class.sub.level` 的字段名是 `my_class.sub`，属性是 `level`。

同一字段下，一个名称只能表示属性或继承中的一种。例如，`character.knight` 如果已经表示骑士类型，就要为骑士数量另取名称：

```text
character.knight          骑士类型
character.knight          骑士数量。错误写法，同名
character.knight_count    骑士数量。正确写法
```

`item.tool` 这样的进一步划分称为子字段。它表示属性还是继承，由字段文档说明。

## 数据由字段的方法管理

一个字段的接口数据由它自己的方法维护。其他字段需要使用这些数据时，按接口说明准备输入并调用方法。例如，`other_class` 调用 `my_class` 的方法来增加经验：

```mcfunction
#> demo:other_class/method
#   调用 my_class 的方法增加经验。
data modify storage demo:io my_class.exp set value 100
function demo:my_class/add_exp
```

方法返回后，调用者可以按接口说明读取结果。接口也可以约定哪些数据允许调用者直接读写。

## 不同写法不能撞名

把名称中的 `:` 和 `/` 全部换成点号后，仍然要能区分含义或归属不同的名称。例如，下面两种写法会变成同一个名字，因此只能用来表示同一归属：

```text
demo:my_class/method    → demo.my_class.method
demo.my_class:method    → demo.my_class.method    同名，只能表示同一归属
```

第一种写法的命名空间是 `demo`，类名是 `my_class`；第二种写法的命名空间是 `demo.my_class`。要表示两个不同归属时，不能使用这组名称。

实体 tag 也使用这种转换方式，见[实体 tag](../frontend/entity-tags.md)。

不同类型的资源可以同名，表示同一件事的不同部分。如进度 `demo:my_class/hurt` 和函数标签 `#demo:my_class/hurt`。

## 同一数据保存位置可以不同

根据用途选择数据的存储位置。同一个数据项放到其他位置时，仍用 `模块.字段.项` 表明它的归属。如果记分板名或本模块的角色 storage ID 已经写明模块名，后面的名称就从字段名开始。例如，`demo` 模块的 `my_class.level` 可以按需要保存在以下位置之一：

```text
score @s demo.my_class.level                  实体分数
entity @s data.demo.my_class.level            实体 NBT
score my_class.level demo                     假玩家分数
storage demo:data my_class.level              本模块的角色 storage
storage other:data cache.demo.my_class.level  其他位置，接在已有路径之后
```

放在其他位置时，如果那里已有 `cache` 这样的路径，就把完整名称接在后面；如果没有，就从模块名开始。长期数据通常选择一种存储形式保存，方法的临时输入放在哪里则由接口约定。

同一数据换位置后，表达的含义保持一致。如果类型、单位或倍率发生变化，就在接口说明中写明换算规则。例如，速度在 NBT 中用 `double` 保存为 `1.25`，在记分板中保存为 `1250`，就说明 `实际值 = 分数 / 1000`，并写明转换时怎样取整。

## 占位符

正文中的占位符含义如下：

```text
<module>    命名空间，如 demo
<class>     完整字段名，如 player、role.knight
<name>      数据项或资源名，如 level、level_up
```

---

严格条文：[S2、S3、S5、S6、S10、N4](../reference/rules.md)
