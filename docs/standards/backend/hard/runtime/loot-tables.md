# 战利品表

## 总览

```text
data/demo/loot_table/my_class/sword.json    战利品表
```

## 命名与使用

战利品表以产物或用途命名。例如：

```mcfunction
loot give @s loot demo:my_class/sword
```

生成物品时，把本包的自定义数据放在以命名空间命名的键下，再按字段和数据项逐层存放，见 [NBT](../../../frontend/nbt.md)。

## 对外使用

战利品表可以作为生成物品的接口，见[其他接口形式](../../../misc/resource-interfaces.md)。

公开战利品表时，说明会生成什么用途的物品，以及调用时需要满足哪些条件。覆盖原版战利品表时，在包文档中列出覆盖范围。

## 其他

战利品表 JSON 使用目标版本的格式。

---

严格条文：[N19、N28、N29](../../../reference/rules.md)
