# 世界资源、初始化与玩家文本

## 世界资源

包使用常加载区块、固定 UUID、工作实体、固定坐标，或修改游戏规则时，在包文档中说明范围和用途。固定实体和常加载区块也可以用 `frank.txt` 的 [world_entity](../frank/syntax.md#world_entity)、[forceload](../frank/syntax.md#forceload) 登记。

### 固定 UUID

手写 UUID 建议避开第三段首位为 `4` 的形式，并使用项目自己的前缀。前缀用 `uuid_prefix` 声明，不同项目选用不同前缀；frankenstein 使用 `c0ffee`，如 `c0ffee-0-0-0-1`。

## 初始化

通过 `#minecraft:load` 或 Lantern Load 调用初始化函数。再次 `/reload` 时，应复用已有设施。例如，只在工作实体不存在时创建它：

```mcfunction
#> demo:__load__
scoreboard objectives add demo dummy
execute unless entity @e[type=minecraft:marker,tag=demo.work] run summon minecraft:marker ~ ~ ~ {Tags:["demo.work","smithed.entity"]}
```

采用其他初始化方式时，在包文档中说明。

## 给玩家看的文字

玩家文本使用翻译组件，翻译键以本包命名空间开头。1.19.4 及以上版本用 `fallback` 提供默认文本：

```mcfunction
tellraw @s {"translate":"demo.player.welcome","fallback":"欢迎！"}
```

调试信息只发给带 `<module>.debug` tag 的玩家：

```mcfunction
tellraw @a[tag=demo.debug] {"text":"[demo] tick"}
```

## Lantern Load

frankenstein 使用 Lantern Load。初始化标签和运行时版本登记见[加载与玩家事件](../misc/loading-and-events.md#lantern-load)。

## 玩家事件

进入、退出、死亡等事件的标签清单见[玩家事件](../misc/loading-and-events.md#玩家事件)。

## 共用工作实体

frankenstein 的共用 UUID、工作位置和清理责任见[共用工作实体](world-entities.md)。

## 改动范围

供其他包依赖的工具包，应按接口说明修改玩家的实体、方块和物品，并写明工作实体、寄存器方块、常加载区块的使用范围和清理责任。玩法包按自身功能确定改动范围。

---

严格条文：[C3、C4、C10、C19、C20、C21、S15](../reference/rules.md)
