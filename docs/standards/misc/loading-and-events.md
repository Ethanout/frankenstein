# 加载与玩家事件

本页列出 frankenstein 的加载和事件约定。通用的初始化要求见[世界资源与初始化](../general/runtime.md#初始化)。

## Lantern Load

frankenstein 使用 [Lantern Load](https://github.com/LanternMC/load)。库的初始化函数登记到 `#load:pre_load`，普通包登记到 `#load:load`。标签只登记根目录的 `demo:__load__`，由它调用各类的初始化函数。

每个包在 `load.status` 记分板上登记版本：假名使用命名空间，分数为 `主×1000000 + 次×1000 + 修订`。例如，`fn` 的 `1.4.2` 版本写成：

```mcfunction
scoreboard players set fn load.status 1004002
```

其他包从这里查询运行中的版本。本包在 `frank.txt` 中声明：

```text
extern load.status
```

## 玩家事件

以下事件标签允许其他包登记函数：

| 标签 | 触发时机 |
| --- | --- |
| `#fn:player/__join__` | 进入世界，含首次 |
| `#fn:player/__first_join__` | 首次进入 |
| `#fn:player/__rejoin__` | 退出后再次进入 |
| `#fn:player/__leave__` | 退出 |
| `#fn:player/__death__` | 死亡 |
| `#fn:player/__respawn__` | 重生 |

退出事件的检测成本较大。玩家 ID 和 UUID 的分工由各子项目决定。登记与调用规则见[函数 · 事件标签](../backend/hard/functions.md#事件标签)。
