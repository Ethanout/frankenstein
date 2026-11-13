# 世界资源、初始化与事件

## 世界资源

如果数据包在存档中占用了常加载区块、固定 UUID 的工作实体、固定坐标，或者修改了原版游戏规则（`gamerule`），必须在包文档中写明占用范围与具体用途。

固定工作实体和常加载区块还可以同时在 `frank.txt` 中通过 [world_entity](../frank/syntax.md#world_entity) 和 [forceload](../frank/syntax.md#forceload) 指令登记，以便检查工具核对。

### 固定 UUID

手动编写固定 UUID 时，建议避开第三段以 `4` 开头的格式（避免与原版随机生成的 UUIDv4 撞号），并使用项目专属的十六进制前缀。前缀可在 `frank.txt` 中用 `uuid_prefix` 声明；frankenstein 项目统一使用 `c0ffee` 前缀（例如 `c0ffee-0-0-0-1`）。

## 初始化

数据包应通过 `#minecraft:load` 或 Lantern Load 调用根目录的初始化入口函数（如 `demo:__load__`），再由它调用各个类的初始化函数。

初始化逻辑必须支持重复执行 `/reload`。对于工作实体等设施，应先检查是否已经存在，仅在不存在时创建，避免每次重载都重复生成：

```mcfunction
#> demo:__load__
scoreboard objectives add demo dummy
execute unless entity @e[type=minecraft:marker,tag=demo.work] run summon minecraft:marker ~ ~ ~ {Tags:["demo.work","smithed.entity"]}
```

如果采用其他方式触发初始化，应在包文档中说明。

## Lantern Load

frankenstein 项目采用 [Lantern Load](https://github.com/LanternMC/load) 管理数据包加载顺序与版本登记：
- **加载标签**：前置基础库的初始化函数登记到 `#load:pre_load`，普通数据包登记到 `#load:load`。标签中只登记根目录的 `demo:__load__`。
- **运行时版本登记**：每个数据包在 `load.status` 记分板上登记当前加载的版本号，以命名空间作为假名，分数按 `主版本 × 1000000 + 次版本 × 1000 + 修订版本` 计算。例如，模块 `fn` 的 `1.4.2` 版本写作：

```mcfunction
scoreboard players set fn load.status 1004002
```

其他数据包可以从 `load.status` 查询前置包在当前存档中的运行版本。由于 `load.status` 是外部公共库提供的记分板，使用它的数据包需在 `frank.txt` 中声明：

```text
extern load.status
```

## 玩家事件

frankenstein 约定使用以下事件标签处理玩家的进入、退出、死亡与重生事件，允许其他数据包按事件标签规则挂载回调函数：

| 事件标签 | 触发时机 |
| --- | --- |
| `#fn:player/__join__` | 玩家进入世界（包含首次进入和重连） |
| `#fn:player/__first_join__` | 玩家首次进入世界 |
| `#fn:player/__rejoin__` | 玩家退出后再次进入世界 |
| `#fn:player/__leave__` | 玩家退出世界 |
| `#fn:player/__death__` | 玩家死亡 |
| `#fn:player/__respawn__` | 玩家重生 |

由于退出事件的检测开销较大，是否启用以及玩家 ID 与 UUID 的具体分工由各子项目决定。事件标签的定义与挂载规则见[函数 · 事件标签](../backend/hard/functions.md#事件标签)。

## 给玩家看的文字

面向玩家展示的界面或聊天文本应当使用翻译组件（`translate`），翻译键以本包命名空间开头。在 1.19.4 及以上版本中，建议同时填写 `fallback` 作为未安装资源包时的默认显示文本：

```mcfunction
tellraw @s {"translate":"demo.player.welcome","fallback":"欢迎！"}
```

开发调试信息不应直接发给普通玩家，而应仅发送给带有 `<module>.debug` tag 的玩家：

```mcfunction
tellraw @a[tag=demo.debug] {"text":"[demo] tick"}
```

## 共用工作实体

frankenstein 各子项目共用的工作实体 UUID 与常驻坐标见[共用工作实体](world-entities.md)。

## 改动范围

作为前置依赖的基础库或工具包，除了执行接口说明中承诺的操作外，不应擅自改动玩家实体、方块或物品；所使用的工作实体、寄存器方块和常加载区块也应在文档中写明范围与清理责任。独立玩法包则按自身玩法设计决定改动范围。

---

严格条文：[C3、C4、C10、C19、C20、C21、N27、S15](../reference/rules.md)
