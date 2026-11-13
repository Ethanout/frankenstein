# 共用工作实体

frankenstein 项目约定了一组供各子项目共用的固定工作实体 UUID：

```text
c0ffee-0-0-0-0    临时工作实体
c0ffee-0-0-0-1    主世界常驻 marker
c0ffee-0-0-0-2    主世界常驻 item_display
c0ffee-0-0-0-3    主世界常驻 text_display
c0ffee-0-0-0-4    主世界常驻雪球（用于切换执行者）
```

使用这些共用实体的包，应在包文档中说明具体用途与清理责任。

## 临时工作实体

`c0ffee-0-0-0-0` 用于函数内部的临时操作（包括跨维度操作），使用完毕后应在当前函数结束前将其删除。

## 常驻实体

> [!NOTE]
> 以下常驻坐标及利用雪球切换执行者的做法尚待在目标版本中实测验证。

常驻工作实体统一放置在主世界坐标 `29999968 0 12648432`（对应区块坐标 `1874998 790527`）。在数据包中使用 `forceload` 命令开启常加载时，注意命令参数填写的是方块水平坐标：

```mcfunction
execute in minecraft:overworld run forceload add 29999968 12648432
```

在 `frank.txt` 中登记这些世界资源时，`forceload` 指令填写的是区块坐标，写法见[配置语法 · world_entity](../frank/syntax.md#world_entity)。

其中，常驻雪球（`c0ffee-0-0-0-4`）可用于将命令执行者切换为已知 UUID 的目标实体：先将目标实体的 UUID 写入该雪球的 `Owner` NBT，再通过 `execute as c0ffee-0-0-0-4 on origin` 即可将执行者切换为该目标实体。

## 清理责任

上述共用工作实体由提供它们的基础库统一负责清理。各数据包自行创建的独占工作实体，则由各包自己的卸载入口（`__unload__`）负责清理，详见[协作 · 更新和卸载](collaboration.md#更新和卸载)。
