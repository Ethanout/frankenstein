# 其他数据包资源

除函数、资源标签和进度/附魔外，数据包中还包含谓词、物品修饰器、战利品表、数值提供器、结构模板、配方以及世界生成等资源。本页统一说明这些资源的命名、引用范围与接口用法。

所有资源的目录层级与引用范围均遵循[统一资源规则](README.md#命名与调用范围)，参数穷举时的目录规则见[穷举文件](README.md#穷举文件)。JSON 与结构文件的内部格式以项目支持的 Minecraft 版本为准。

## 资源作为公开接口

非函数资源也可以直接作为公开接口提供给外部调用。例如，提供战利品表 `demo:item/reward`，让调用方直接通过 `/loot` 命令获取随机奖励物品：

| 资源类型 | 作为接口提供的功能 | 命名依据 | 示例 ID |
| --- | --- | --- | --- |
| [谓词](#谓词predicate) | 判断实体、方块或环境条件 | 条件名称 | `demo:player/is_ready` |
| [物品修饰器](#物品修饰器item-modifier) | 修改物品组件或属性 | 操作名称 | `demo:item/set_damage` |
| [战利品表](#战利品表loot-table) | 生成特定物品或随机掉落 | 产物或用途 | `demo:item/reward` |
| [数值提供器](#数值提供器number-provider) | 计算或随机生成数值 | 数值含义 | `demo:math/damage` |
| [结构模板](#结构模板structure) | 放置建筑或方块结构 | 建筑或用途 | `demo:building/gate` |
| [配方](#配方recipe) | 合成或烧炼产物 | 产物名称 | `demo:item/sword` |

对外公开这些资源接口时，应在包文档中说明其使用条件、产生的结果，以及会修改哪些数据、物品或方块。对于无法按默认命名规则被检查工具识别的资源接口，可在 `frank.txt` 中[补充声明](../../frank/config/README.md#补充接口声明)。

## 谓词（Predicate）

```text
data/demo/predicate/my_class/is_sneaking.json       谓词文件（普通接口）
data/demo/tags/predicate/my_class/is_sneaking.json  谓词标签（封装接口）
```

谓词按它所判断的**条件**命名（如 `is_sneaking`、`is_ready`）：

```mcfunction
execute as @a if predicate demo:my_class/is_sneaking run function demo:my_class/method
```

- **普通接口与封装接口**：单个谓词文件对应普通接口；谓词标签可以组合一个或多个谓词，作为封装接口使用（命名与调用范围同[函数 · 封装接口](functions.md#封装接口)）：

```mcfunction
execute as @a[predicate=#demo:my_class/is_sneaking] run function demo:my_class/method
```

- **用函数实现条件判断**：如果某个条件需要执行多条命令才能判断，也可以写成声明为 `return(bool)` 的函数，供调用方通过 `execute if function` 调用（详见[返回值](contracts.md#返回值)）：

```mcfunction
execute if function demo:my_class/is_player run function demo:my_class/method
```

## 物品修饰器（Item Modifier）

```text
data/demo/item_modifier/player/set_damage.json
```

物品修饰器按它所执行的**操作**命名（如 `set_damage`）。公开物品修饰器时，应说明它会修改物品的哪些组件或数据；若向物品写入自定义 NBT 数据，路径应遵循[前台 NBT 命名规则](../../frontend/nbt.md)。

## 战利品表（Loot Table）

```text
data/demo/loot_table/my_class/sword.json
```

战利品表按生成的**产物或用途**命名（如 `sword`、`reward`）：

```mcfunction
loot give @s loot demo:my_class/sword
```

战利品表生成的物品若带有自定义数据，同样应放在以本包命名空间命名的键下（见[前台 NBT](../../frontend/nbt.md)）。如果数据包覆盖了原版战利品表，需在包文档中列出覆盖范围。

## 数值提供器（Number Provider）

数值提供器的目录层级和引用权限与[函数方法和中间过程](functions.md#方法)完全一致。例如，`count.json` 可以将同名子目录下的 `count/limit.json` 作为自己的中间过程引用：

```text
data/demo/context_int_provider/my_class/
├── count.json
└── count/
    └── limit.json
```

在 `count.json` 中引用 `demo:my_class/count/limit` 作为随机上限：

```json
{
  "type": "minecraft:uniform",
  "min": 1,
  "max": "demo:my_class/count/limit"
}
```

注意：**读取数值提供器不会使调用方当前的 `#a` 临时变量或 `temp` 存储数据失效。**

## 结构模板（Structure）

```text
data/demo/structure/building/gate.nbt
```

结构模板按**建筑或结构用途**命名（如 `gate`）：

```mcfunction
place template demo:building/gate ~ ~ ~
```

公开结构模板时，应在文档中写明放置基准点、占用的空间尺寸以及结构内是否包含实体。

## 配方（Recipe）

```text
data/demo/recipe/item/sword.json
```

配方按合成出的**产物**命名。公开配方时应说明产物及获取方式；若覆盖了原版或其他包的配方，应在包文档中说明覆盖范围。

## 维度、世界生成与实体变种

在进入存档世界前加载的静态注册表资源（如维度 `dimension/`、维度类型 `dimension_type/`、生物群系 `worldgen/biome/`、密度函数 `worldgen/density_function/` 以及鸡、牛、狼等实体变种），同样按 `<模块>:<字段>/<名称>` 组织：

```text
data/demo/dimension/world/arena.json                    demo:world/arena
data/demo/dimension_type/world/arena.json               demo:world/arena
data/demo/worldgen/biome/world/ash_fields.json          demo:world/ash_fields
data/demo/worldgen/density_function/world/terrain.json  demo:world/terrain
```

同一个自定义维度所使用的各类世界生成资源，可以统一归入各资源类型目录下的同一个字段文件夹（如 `world/`）中。实体变种则按实体对象及变种名称命名。

由于维度与世界生成资源直接影响存档结构，应在包文档中写明支持的游戏版本、依赖的注册表项以及对存档的影响；升级版本并修改这些资源时，需同时处理旧存档的数据迁移。

---

严格条文：[C23、N19、N28、N29、N35、V7](../../reference/rules.md)
