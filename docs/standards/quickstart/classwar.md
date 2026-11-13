# Classwar 示例说明

本示例实现了一个简单的职业战斗玩法：玩家可以选择成为骑士、狂战士或法师。骑士获得铁剑、全套铁甲和速度 I；狂战士获得铁斧、力量 I 和抗性提升 I；法师可以发射沿视线飞行的子弹，子弹在飞行 40 tick 后爆炸。

完整的可运行数据包源码位于 [classwar/](classwar/README.md)。本示例同时展示了角色标识、周期调度和实体创建的多种可选写法，实际项目开发时可根据需要选用。

## 快速试用

将整个 `classwar` 文件夹复制到存档的 `datapacks/` 目录下，进入游戏并在聊天栏依次执行：

```text
/reload
/function demo:role.wizard/__set__
/execute at @s run function demo:role.wizard/shoot
```

切换其他职业、清除职业身份等更多操作命令见[示例包说明](classwar/README.md#安装与试用)。

## 用类组织角色

```text
data/demo/function/
├── __load__.mcfunction
├── __tick__.mcfunction
├── role/
├── role.knight/
├── role.basaker/
├── role.wizard/
└── role.wizard.bullet/
```

在这里，`demo` 是模块名（命名空间），`function/` 下的每个文件夹对应一个类：
- `role.knight`、`role.basaker` 和 `role.wizard` 分别代表三种职业，继承自基类 `role`。
- `role.wizard.bullet` 代表法师发射的子弹，作为 `role.wizard` 的子字段。

所有类文件夹都直接平铺在 `function/` 根目录下，通过名称中的点号 `.` 表达继承或从属层级（完整文件树见[示例包文件组织](classwar/README.md#文件组织)，概念说明见[字段](../general/fields.md)）。

## 设置和清除角色

当把玩家设为骑士时，`role.knight/__set__.mcfunction` 会先调用父类 `role/__set__` 完成公共的角色重置与基础标记，再添加骑士专属 tag、发放铁质装备并赋予速度效果：

```mcfunction
#> demo:role.knight/__set__
#   将执行者设为骑士，装备铁剑和铁甲，并立即给予一秒速度 I。
# @usage
#   function demo:role.knight/__set__

function demo:role/__set__
tag @s add demo.role.knight
# 也可以改用实体分数标识职业，例如：
# scoreboard players set @s demo.role 1

item replace entity @s weapon.mainhand with minecraft:iron_sword
item replace entity @s armor.head with minecraft:iron_helmet
item replace entity @s armor.chest with minecraft:iron_chestplate
item replace entity @s armor.legs with minecraft:iron_leggings
item replace entity @s armor.feet with minecraft:iron_boots
effect give @s minecraft:speed 1 0 true
```

其中，父类方法 `role/__set__` 负责先清除玩家身上可能已有的旧职业，再打上模块与基类的公共 tag：

```mcfunction
#> demo:role/__set__
#   清除执行者的旧角色，再添加基础角色身份。

function demo:role/__clear__
tag @s add demo
tag @s add demo.role
```

清除职业身份时，`role/__clear__` 会根据玩家当前的职业 tag 分发调用对应子类的 `__clear__` 方法，最后移除基础的 `demo.role` 标记：

```mcfunction
#> demo:role/__clear__
#   清除执行者当前的角色身份。
# @usage
#   function demo:role/__clear__

# 若采用实体分数 @s demo.role 标识职业，也可在此处统一重置为 -1：
# scoreboard players set @s demo.role -1

execute if entity @s[tag=demo.role.knight] run function demo:role.knight/__clear__
execute if entity @s[tag=demo.role.basaker] run function demo:role.basaker/__clear__
execute if entity @s[tag=demo.role.wizard] run function demo:role.wizard/__clear__
tag @s remove demo.role
```

## 每 tick 更新角色

原版 `#minecraft:tick` 标签中只登记根目录的全局入口 `demo:__tick__`。该函数先查询当前游戏时间并计算除以 20 的余数 `20time`，随后调用 `demo:role/__tick__`：

```mcfunction
#> demo:__tick__
#   计算本 tick 的计时值，再运行角色逻辑。

execute store result score time demo run time query gametime
scoreboard players operation 20time demo = time demo
scoreboard players operation 20time demo %= 20 demo
function demo:role/__tick__
```

`demo:role/__tick__` 负责筛选出所有拥有职业的玩家以及场上的法师子弹，分别调用它们的逐实体更新方法 `__etick__`（名称中的 `e` 代表 entity）：

```mcfunction
#> demo:role/__tick__
#   更新角色玩家和已发射的子弹。

execute as @a[tag=demo.role] at @s run function demo:role/__etick__
execute as @e[type=minecraft:marker,tag=demo.role.wizard.bullet] at @s run function demo:role.wizard.bullet/__etick__
```

在 `demo:role/__etick__` 中，执行者 `@s` 已经是单个职业玩家，函数再根据具体职业分发到各子类的更新方法：

```mcfunction
#> demo:role/__etick__
#   按当前玩家的角色运行逐实体逻辑。

execute if entity @s[tag=demo.role.knight] if score 20time demo matches 0 run function demo:role.knight/__20tick0__
execute if entity @s[tag=demo.role.basaker] run function demo:role.basaker/__etick__

# 若使用实体分数 @s demo.role 标识职业（1 为骑士，2 为狂战士），也可写作：
# execute if score @s demo.role matches 1 if score 20time demo matches 0 run function demo:role.knight/__20tick0__
# execute if score @s demo.role matches 2 run function demo:role.basaker/__etick__
```

注意这里骑士与狂战士展示了两种不同的降频组织方式：
- **狂战士（推荐写法）**：统一以 `role.basaker/__etick__` 作为唯一入口，在入口内部判断 `20time demo` 是否为 `0`，满足条件时再调用中间过程 `__etick__/give_effect`：
  ```mcfunction
  #> demo:role.basaker/__etick__
  #   每 20 tick 更新当前玩家的力量效果和抗性效果。

  execute if score 20time demo matches 0 run function demo:role.basaker/__etick__/give_effect
  ```
- **骑士（演示降频命名）**：在调用前判断余数，直接调用命名为 `role.knight/__20tick0__` 的自动方法。实际项目中更推荐狂战士的写法，以便后续在同一个入口内增加其他周期的逻辑（详见[自动方法一览 · tick 变体](../general/auto-methods.md#tick-变体)）。

## 创建、更新和删除子弹

法师子弹实体通过 `__new__` 创建、通过 `__del__` 销毁。

在 `role.wizard.bullet/__new__` 中，通过 `execute summon` 生成 `marker` 实体，并立即以该新实体为执行者运行中间过程 `__new__/init` 完成朝向与初始年龄设置：

```mcfunction
#> demo:role.wizard.bullet/__new__
#   在当前执行位置创建子弹，沿当前执行方向飞行。
# @usage
#   execute at @s anchored eyes positioned ^ ^ ^1 run function demo:role.wizard.bullet/__new__

execute summon minecraft:marker run function demo:role.wizard.bullet/__new__/init
# 在不支持 execute summon 的旧版本中，也可先带临时 tag 召唤实体，再选中初始化：
# summon minecraft:marker ~ ~ ~ {Tags:["demo.init"]}
# execute as @e[tag=demo.init,limit=1] run function demo:role.wizard.bullet/__new__/init
```

（若采用下方注释中的临时 tag 方案，则必须在 `__new__/init` 结束前执行 `tag @s remove demo.init` 将临时 tag 移除。）

每颗子弹在自己的 `__etick__` 中播放末地烛粒子并将年龄加 1：当年龄达到 40 tick 时触发 `explode` 爆炸并销毁自身；未满 40 tick 时则向前移动 0.5 格：

```mcfunction
particle minecraft:end_rod ~ ~ ~ 0 0 0 0 1 force
scoreboard players add @s demo.role.wizard.bullet.age 1
execute if score @s demo.role.wizard.bullet.age matches 40.. run return run function demo:role.wizard.bullet/explode

# 将位移放在最后执行，避免同一函数内的后续命令仍停留在移动前的旧坐标执行
tp @s ^ ^ ^0.5
```

`explode` 方法负责生成爆炸粒子与音效、对周围 3 格内的实体造成 6 点魔法伤害，最后调用 `role.wizard.bullet/__del__` 销毁子弹实体。

## 接口与配置

示例包对外公开的接口列表见[示例包说明 · 接口与配置](classwar/README.md#接口与配置)。根目录下的 [frank.txt](classwar/frank.txt) 声明了包版本号、导入的 `frankenstein` 规范以及检查等级；所有接口均符合默认命名规则，无需额外编写补充接口声明。
