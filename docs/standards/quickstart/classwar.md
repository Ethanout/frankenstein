# Classwar

本例给玩家设置骑士、狂战士或法师身份。骑士获得铁剑、铁甲和速度 I，狂战士获得一把铁斧、力量 I 和抗性提升 I。法师可以发射子弹，子弹向前飞行，40 tick 后爆炸。

完整数据包在 [classwar/](classwar/README.md)。

本例展示角色标识、周期逻辑和实体创建的多种写法，实际开发时可以按需选择。

## 先试一下

把整个 `classwar` 文件夹复制到存档的 `datapacks/` 中，然后在游戏聊天栏运行：

```text
/reload
/function demo:role.wizard/__set__
/execute at @s run function demo:role.wizard/shoot
```

切换角色、清除角色等操作见[示例说明](classwar/README.md#安装与试用)。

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

`demo` 是模块名，每个文件夹是一个类。`role.knight`、`role.basaker` 和 `role.wizard` 分别表示三种角色，继承 `role`；`role.wizard.bullet` 表示法师子弹。

这些类各自放在函数根目录下，名称中的点号表示继承关系。完整目录见[文件组织](classwar/README.md#文件组织)，继承关系见[字段](../general/fields.md)。

## 设置和清除角色

骑士的 `role.knight/__set__.mcfunction` 先调用 `role/__set__`，再添加骑士 tag、发放装备和速度效果：

```mcfunction
#> demo:role.knight/__set__
#   将执行者设为骑士，装备铁剑和铁甲，并立即给予一秒速度 I。
# @usage
#   function demo:role.knight/__set__

function demo:role/__set__
tag @s add demo.role.knight
# 也可以用实体分数表示角色。
# scoreboard players set @s demo.role 1

item replace entity @s weapon.mainhand with minecraft:iron_sword
item replace entity @s armor.head with minecraft:iron_helmet
item replace entity @s armor.chest with minecraft:iron_chestplate
item replace entity @s armor.legs with minecraft:iron_leggings
item replace entity @s armor.feet with minecraft:iron_boots
effect give @s minecraft:speed 1 0 true
```

`role/__set__` 负责统一处理角色。
```mcfunction
#> demo:role/__set__
#   清除执行者的旧角色，再添加基础角色身份。

function demo:role/__clear__
tag @s add demo
tag @s add demo.role
```

清除角色时，`role/__clear__` 根据当前角色调用对应的 `__clear__`，最后移除 `demo.role`。
```mcfunction
#> demo:role/__clear__
#   清除执行者当前的角色身份。
# @usage
#   function demo:role/__clear__

# 也可以使用 @s demo.role 记分板来标识角色，方便统一移除
# scoreboard players set @s demo.role -1

execute if entity @s[tag=demo.role.knight] run function demo:role.knight/__clear__
execute if entity @s[tag=demo.role.basaker] run function demo:role.basaker/__clear__
execute if entity @s[tag=demo.role.wizard] run function demo:role.wizard/__clear__
tag @s remove demo.role
```

## 每 tick 更新角色

游戏的 tick 标签只登记根入口 `demo:__tick__`。
```mcfunction
#> demo:__tick__
#   计算本 tick 的计时值，再运行角色逻辑。

execute store result score time demo run time query gametime
scoreboard players operation 20time demo = time demo
scoreboard players operation 20time demo %= 20 demo
function demo:role/__tick__
```

`demo:__tick__` 再调用 `demo:role/__tick__`：
```mcfunction
#> demo:role/__tick__
#   更新角色玩家和已发射的子弹。

# 对每个实体运行的 tick 函数，会在前面加上 e，表示 entity。
execute as @a[tag=demo.role] at @s run function demo:role/__etick__
execute as @e[type=minecraft:marker,tag=demo.role.wizard.bullet] at @s run function demo:role.wizard.bullet/__etick__
```


接着进入 `demo:role/__etick__`。其中的 `@s` 就是当前玩家，再按角色调用对应方法：

```mcfunction
#> demo:role/__etick__
#   按当前玩家的角色运行逐实体逻辑。

execute if entity @s[tag=demo.role.knight] if score 20time demo matches 0 run function demo:role.knight/__20tick0__
execute if entity @s[tag=demo.role.basaker] run function demo:role.basaker/__etick__

# 也可以用实体分数 @s demo.role 表示角色：1 为骑士，2 为狂战士。
# execute if score @s demo.role matches 1 if score 20time demo matches 0 run function demo:role.knight/__20tick0__
# execute if score @s demo.role matches 2 run function demo:role.basaker/__etick__
```

`20time demo` 表示当前游戏时间除以 20 的余数，见上方的 `demo:__tick__`。

狂战士在自己的 `__etick__` 中判断 `20time demo` 分数是否为 0，是则给予药水效果：

```mcfunction
#> demo:role.basaker/__etick__
#   每 20 tick 更新当前玩家的力量效果和抗性效果。

execute if score 20time demo matches 0 run function demo:role.basaker/__etick__/give_effect
```

示例包中骑士的 `demo:role.knight/__20tick0__` 函数表示这个 tick 函数在 `20time demo` 分数为 0 时运行。

这种写法仅用于演示命名。实际开发更推荐在 `__tick__` 或 `__etick__` 中判断 `20time demo` 分数，方便以后扩展，见[自动方法](../general/auto-methods.md#tick-变体)。

## 创建、更新和删除子弹

子弹用 `__new__` 创建、`__del__` 删除。

子弹的 `__new__` 让新建的 marker 运行中间过程 `__new__/init`：

```mcfunction
#> demo:role.wizard.bullet/__new__
#   在当前执行位置创建子弹，沿当前执行方向飞行。
# @usage
#   execute at @s anchored eyes positioned ^ ^ ^1 run function demo:role.wizard.bullet/__new__

execute summon minecraft:marker run function demo:role.wizard.bullet/__new__/init
# 也可以先添加临时 tag，再选择新实体进行初始化。
# summon minecraft:marker ~ ~ ~ {Tags:["demo.init"]}
# execute as @e[tag=demo.init,limit=1] run function demo:role.wizard.bullet/__new__/init
```

`init` 设置 tag、朝向，并将年龄设为 0。

如果使用临时 tag ，则需要在 `demo:role.wizard.bullet/__new__/init` 中运行 `tag @s remove demo.init`。

每个子弹在自己的 `__etick__` 中播放粒子效果，然后更新年龄。年龄满 40 tick 时，子弹爆炸；没满 40 tick 时，子弹前进半格：

```mcfunction
particle minecraft:end_rod ~ ~ ~ 0 0 0 0 1 force
scoreboard players add @s demo.role.wizard.bullet.age 1
execute if score @s demo.role.wizard.bullet.age matches 40.. run return run function demo:role.wizard.bullet/explode

# 最后再移动，避免后续命令仍在移动前的位置执行。
tp @s ^ ^ ^0.5
```

`explode` 生成爆炸特效，并对三格内的实体造成 6 点魔法伤害，再调用 `__del__` 删除子弹。

## 接口与配置

公开入口见[示例包说明](classwar/README.md#接口与配置)。[frank.txt](classwar/frank.txt) 声明包版本、采用的规范和检查等级；接口按命名约定识别，无需另列清单。
