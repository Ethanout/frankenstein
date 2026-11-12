# 共用工作实体

```text
c0ffee-0-0-0-0    临时工作实体
c0ffee-0-0-0-1    主世界 marker
c0ffee-0-0-0-2    主世界 item_display
c0ffee-0-0-0-3    主世界 text_display
c0ffee-0-0-0-4    主世界雪球
```

这组 UUID 供 frankenstein 各包共用。包文档写明使用的位置和清理责任。

## 临时工作实体

`c0ffee-0-0-0-0` 用于临时操作，函数结束后删除，跨维度操作时也可使用。

## 常驻实体

以下位置和雪球切换执行者的方式尚待目标版本实测。

约定的常驻位置是主世界 `29999968 0 12648432`，对应区块 `1874998 790527`。配置常加载区块时，命令中填写方块坐标：

```mcfunction
execute in minecraft:overworld run forceload add 29999968 12648432
```

在 `frank.txt` 中用 `world_entity`、`forceload` 登记实体和常加载区块，并核对其他包的占用。写法见[配置语法](../frank/syntax.md#world_entity)。

雪球用于把执行者切换为另一个目标实体：先把目标的 UUID 写入雪球的 `Owner`，再用 `execute on origin` 切换到这个目标。

## 清理

共用实体由提供它们的库负责清理。各包的独占工作实体由本包的卸载入口清理，见[协作 · 更新和卸载](collaboration.md#更新和卸载)。
