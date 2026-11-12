# 世界资源、初始化与玩家文本

## 总览

```text
world_entity ...     固定工作实体
forceload ...        常加载区块
# demo:__load__      包的初始化入口
load.status         Lantern Load 的版本登记
<module>.debug      接收调试信息的玩家 tag
```

## 世界资源

包需要使用常加载区块、固定 UUID、工作实体或固定坐标，或者需要修改游戏规则时，在包文档中说明。固定实体和常加载区块也可以登记在 `frank.txt` 中。例如：

```text
world_entity c0ffee-0-0-0-1 minecraft:marker minecraft:overworld
forceload minecraft:overworld 1874998 790527
```

### 固定 UUID

手写 UUID 建议避开版本 4，即第三段首位为 `4` 的形式，并使用项目自己的前缀。如：

```text
c0ffee-0-0-0-1       frankenstein 的工作实体
```

前缀在 `frank.txt` 中用 `uuid_prefix` 声明，不同项目选用不同前缀。frankenstein 使用 `c0ffee`。

## 初始化

通过 `#minecraft:load` 或 Lantern Load 调用包的初始化函数。玩家再次执行 `/reload` 时，初始化函数应复用已经创建的设施。例如，下面的命令只在工作实体不存在时创建它：

```mcfunction
#> demo:__load__
scoreboard objectives add demo dummy
execute unless entity @e[type=minecraft:marker,tag=demo.work] run summon minecraft:marker ~ ~ ~ {Tags:["demo.work","smithed.entity"]}
```

采用其他初始化方式时，在包文档中说明。

## 给玩家看的文字

给玩家显示文字时，使用翻译组件，翻译键以本包命名空间开头。在 1.19.4 及以上版本中，用 `fallback` 提供默认文本。例如：

```mcfunction
tellraw @s {"translate":"demo.my_class.welcome","fallback":"欢迎！"}
```

调试信息只发给带 `demo.debug` tag 的玩家：

```mcfunction
tellraw @a[tag=demo.debug] {"text":"[demo] tick"}
```

## Lantern Load

frankenstein 使用 [Lantern Load](https://github.com/LanternMC/load)。库的初始化函数登记到 `#load:pre_load`，普通包登记到 `#load:load`。

标签中登记根目录的 `demo:__load__`，再由这个函数调用各类的初始化函数，见[函数 · 自动方法](../backend/hard/functions.md#自动方法)。

每个包在 `load.status` 记分板上登记自己的版本。用命名空间作为假名，把版本号按 `主×1000000 + 次×1000 + 修订` 换算成分数。例如：

```mcfunction
scoreboard players set fn load.status 1004002
```

这条命令登记的是 `fn` 包的 `1.4.2` 版本。其他包在运行时从这里查询版本；本包在 `frank.txt` 中声明 `extern load.status`。

## 玩家事件

frankenstein 的玩家事件标签允许其他包登记函数：

```text
#fn:player/__join__         进入世界，含首次
#fn:player/__first_join__   首次进入
#fn:player/__rejoin__       退出后再次进入
#fn:player/__leave__        退出
#fn:player/__death__        死亡
#fn:player/__respawn__      重生
```

退出事件的检测成本较大。玩家 ID 和 UUID 的分工由各子项目决定。事件标签的调用规则见[函数 · 事件标签](../backend/hard/functions.md#事件标签)。

## 共用工作实体

各包使用统一的 UUID、工作位置和常加载区块，见[共用工作实体](world-entities.md)。

## 改动范围

供其他包依赖的工具包，应只按接口说明修改玩家的实体、方块和物品。使用工作实体、寄存器方块或常加载区块时，要写明使用范围和清理责任。玩法类包则按自身功能确定改动范围。

---

严格条文：[C3、C4、C10、C19、C20、C21、S15](../reference/rules.md)
