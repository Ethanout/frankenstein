# 队伍和 bossbar

## 总览

```text
team add demo.my_class.red                         队伍：模块.类.名称
bossbar add demo:my_class/energy {"translate":"demo.bossbar.energy","fallback":"能量"}    bossbar：模块:类/名称
```

## 队伍

队伍内部名写成 `模块.类.名称`，分组较少时可以使用 `demo.party` 这样的短名。如：

```mcfunction
team add demo.my_class.red
team modify demo.my_class.red displayName {"translate":"demo.team.red","fallback":"红队"}
```

命令中用 `demo.my_class.red` 指定这个队伍，玩家界面显示的则是“红队”。显示给玩家的文字使用翻译组件。

## bossbar

bossbar ID 写成 `模块:类/名称`。如：

```mcfunction
bossbar add demo:my_class/energy {"translate":"demo.bossbar.energy","fallback":"能量"}
bossbar set demo:my_class/energy max 1000
execute store result bossbar demo:my_class/energy value run scoreboard players get @s demo.my_class.energy
```

bossbar 和维护它的函数可以属于同一类。如 `demo:my_class/energy` 由 `demo:my_class/update_energy` 更新。

把记分板分数或后台计算结果写入 bossbar 时，在接口说明中写明数值范围、单位和缩放方式。

## 有效期与清理

队伍、成员关系和 bossbar 需要保存多久，由用途决定。接口会改变队伍成员、bossbar 数值或哪些玩家可以看到 bossbar 时，要在接口说明中写明这些改动。

卸载时清理本包拥有的队伍和 bossbar。跨包使用按所属包的接口约定。

名称使用目标版本允许的字符和长度。玩家文本的写法见[世界资源 · 给玩家看的文字](../general/runtime.md#给玩家看的文字)。

---

严格条文：[C1、C2、C20](../reference/rules.md)
