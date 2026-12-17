# Classwar 示例数据包

这是 [Classwar](../classwar.md) 的配套数据包，适用于 Minecraft Java 26.3，使用原版 load 和 tick 标签，无需其他数据包。

本例展示角色标识、周期逻辑和实体创建的多种写法，实际开发时可以按需选择。

## 安装与试用

把整个 `classwar` 文件夹复制到存档的 `datapacks/` 中，进入游戏后执行 `/reload`。

在聊天栏选择一个角色：

```text
/function demo:role.knight/__set__
/function demo:role.basaker/__set__
/function demo:role.wizard/__set__
```

每次选择都会清除旧角色的身份。骑士获得铁剑、铁甲和速度 I，狂战士获得一把铁斧、力量 I 和抗性提升 I。

法师用下面的命令沿视线发射子弹：

```text
/execute at @s run function demo:role.wizard/shoot
```

子弹是沿视线飞行的 marker，每 tick 前进半格。第 40 tick（正常速度下约 2 秒）在当前位置爆炸，播放粒子和音效后消失。爆炸对三格内的实体造成 6 点魔法伤害，跳过 marker 和带 `smithed.strict` 的实体。子弹不检测碰撞，爆炸不破坏方块。

清除当前角色：

```text
/function demo:role/__clear__
```

骑士的设置会覆盖主手和四个护甲栏，狂战士的设置会覆盖主手。清除角色身份时保留装备。取消法师身份后，已经发射的子弹继续运行。

## 文件组织

```text
data/demo/function/
├── __load__.mcfunction
├── __tick__.mcfunction
├── role/
│   ├── __set__.mcfunction
│   ├── __clear__.mcfunction
│   ├── __tick__.mcfunction
│   └── __etick__.mcfunction
├── role.knight/
│   ├── __set__.mcfunction
│   ├── __clear__.mcfunction
│   └── __20tick0__.mcfunction
├── role.basaker/
│   ├── __set__.mcfunction
│   ├── __clear__.mcfunction
│   ├── __etick__.mcfunction
│   └── __etick__/
│       └── give_effect.mcfunction
├── role.wizard/
│   ├── __set__.mcfunction
│   ├── __clear__.mcfunction
│   └── shoot.mcfunction
└── role.wizard.bullet/
    ├── __new__.mcfunction
    ├── __new__/
    │   └── init.mcfunction
    ├── __etick__.mcfunction
    ├── explode.mcfunction
    └── __del__.mcfunction
```

`__set__` 和 `__clear__` 改变现有玩家的身份；`__new__` 和 `__del__` 创建、删除子弹实体。`shoot`、`explode` 是普通方法，`__new__/init` 和 `__etick__/give_effect` 是各自方法的中间过程。

`role/__tick__` 每 tick 选择角色玩家，再由 `role/__etick__` 按当前玩家的角色调用对应方法：

```mcfunction
execute as @a[tag=demo.role] at @s run function demo:role/__etick__
```

骑士用 `__20tick0__` 演示周期命名，由 `role/__etick__` 判断周期后调用，给予一秒速度 I。狂战士则在 `__etick__` 内判断周期，再调用中间过程 `__etick__/give_effect`，给予一秒力量 I 和抗性提升 I。

实际开发更推荐将同一类的周期逻辑集中在 `__tick__` 或 `__etick__` 中，便于以后增加其他周期的逻辑，见[魔法方法](../../general/magic-methods.md#tick-变体)。法师没有逐 tick 行为，因此省略 tick 方法。

`role/__tick__` 还会为每颗子弹直接调用 `role.wizard.bullet/__etick__`。

```mcfunction
execute as @e[type=minecraft:marker,tag=demo.role.wizard.bullet] at @s run function demo:role.wizard.bullet/__etick__
```

## 数据

| 位置 | 用途 |
| --- | --- |
| 实体 tag `demo.role.knight` 等 | 玩家当前角色 |
| 实体分数 `demo.role`（可选） | 用角色编号代替各角色的 tag |
| 实体 tag `demo.role.wizard.bullet` | 标记子弹 |
| 实体分数 `demo.role.wizard.bullet.age` | 每个子弹已经运行的 tick 数 |
| 假玩家 `time demo`、`20time demo` | 当前 tick 的游戏时间和除以 20 的余数 |
| 假玩家 `20 demo` | 常量 |

子弹[初始化](data/demo/function/role.wizard.bullet/__new__/init.mcfunction)时逐个添加 `demo`、`demo.role`、`demo.role.wizard`、`demo.role.wizard.bullet`、`smithed.entity` 和 `smithed.strict`。因此 `@e[tag=demo.role.wizard]` 也会选中子弹。只选法师玩家时用 `@a[tag=demo.role.wizard]`。

`__new__` 中还给出了用临时 tag 选择新实体的写法，对应的 `init` 中附有移除临时 tag 的命令。

## 接口与配置

本包的公开入口包括：

- 各角色的 `__set__` 和 `__clear__`：选择、清除对应角色。
- `demo:role/__clear__`：清除当前角色。
- `demo:role.wizard/shoot`：发射法师子弹。
- `demo:role.wizard.bullet/__new__`：创建子弹。

[frank.txt](frank.txt) 声明包版本、采用的规范和检查等级。这些入口按命名约定识别，无需重复登记。文件末尾的注释展示了如何用 `api use` 引入 [roles.txt](roles.txt) 接口规则文件。
