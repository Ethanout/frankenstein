# 队伍和 bossbar

## 总览

```text
team add demo.my_class.red                                                       队伍名：模块.类.名称
bossbar add demo:my_class/energy {"translate":"demo.bossbar.energy","fallback":"能量"}  bossbar ID：模块:类/名称
```

## 队伍

队伍（Team）的内部名称写成 `模块.类.名称`；如果包内的队伍分组较少、无需按类细分，也可以简化为 `模块.名称`（如 `demo.party`）：

```mcfunction
team add demo.my_class.red
team modify demo.my_class.red displayName {"translate":"demo.team.red","fallback":"红队"}
```

命令中通过内部名称 `demo.my_class.red` 引用该队伍，面向玩家展示的队名则通过翻译组件设置。

## bossbar

bossbar 使用命名空间 ID，格式为 `模块:类/名称`：

```mcfunction
bossbar add demo:my_class/energy {"translate":"demo.bossbar.energy","fallback":"能量"}
bossbar set demo:my_class/energy max 1000
execute store result bossbar demo:my_class/energy value run scoreboard players get @s demo.my_class.energy
```

建议将 bossbar 与负责更新它的函数归入同一个类下（例如 `demo:my_class/energy` 由 `demo:my_class/update_energy` 负责维护）。

当把记分板分数或后台计算结果同步到 bossbar 时，应在接口说明中写明数值范围、单位或缩放比例。

## 有效期与清理

队伍、队伍成员关系以及 bossbar 的保留时间由具体玩法用途决定。如果某个公开接口会改变实体的队伍归属、修改 bossbar 数值或调整 bossbar 的可见玩家列表，应在接口说明中写明这些改动。

卸载数据包时，应在卸载入口中一并清理本包创建的队伍和 bossbar。玩家界面文本的书写要求见[世界资源 · 给玩家看的文字](../general/runtime.md#给玩家看的文字)。

---

严格条文：[C1、C2、C14、C20、S23](../reference/rules.md)
