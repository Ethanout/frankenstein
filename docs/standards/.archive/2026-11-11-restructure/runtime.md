# 项目加载与世界资源

本页收录不属于单一数据类型的加载、事件与工作实体约定。

## 通用规范

世界占用、初始化、迁移和卸载的共同要求见[通用规范](core.md#世界资源与运行)。

## 项目规范

### 初始化与事件

本项目使用 [Lantern Load](https://github.com/LanternMC/load)：库初始化加入 `#load:pre_load`，普通包加入 `#load:load`。版本登记在 `load.status`，假名为包的命名空间，编码为 `主×1000000 + 次×1000 + 修订`，不再另存一份 storage 版本。

```mcfunction
scoreboard players set fn load.status 1004002
```

表示 `1.4.2`。初始化中按接口使用公共记分板，`frank.txt` 声明 `extern load.status`。

本项目的玩家事件标签如下；实现和调用方遵守 N18，不把它们当作封装标签：

```text
#fn:player/__join__
#fn:player/__first_join__
#fn:player/__rejoin__
#fn:player/__leave__
#fn:player/__death__
#fn:player/__respawn__
```

`__join__` 包含首次加入；`__rejoin__` 是退出后再次加入。退出检测成本较大。玩家 ID 与 UUID 的分工由各子项目决定。

### 工作实体与世界改动

本项目各包共用以下工作实体，并登记固定位置和清理责任。

| UUID | 用途 |
| --- | --- |
| `c0ffee-0-0-0-0` | 临时工作实体，函数结束后删除；跨维度操作时可用 |
| `c0ffee-0-0-0-1` | 主世界 marker |
| `c0ffee-0-0-0-2` | 主世界 item_display |
| `c0ffee-0-0-0-3` | 主世界 text_display |
| `c0ffee-0-0-0-4` | 主世界雪球，用 `Owner` 和 `execute on origin` 转发到指定 UUID |

常驻实体的位置约定为主世界 `29999968 0 12648432`，对应区块 `1874998 790527`：

```mcfunction
execute in minecraft:overworld run forceload add 29999968 12648432
```

坐标和转发方式尚未在目标版本验证。在 `frank.txt` 中登记维度、UUID 和常加载区块，并核对与其他包的坐标冲突。

**S15 · 应该** 前置类工具包除了接口承诺的操作，不改变玩家使用的普通实体、方块和物品；工作实体、寄存器方块和常加载区块的使用要有明确范围和清理责任。玩法类包按自己的功能定义改动范围。

