# 其他接口形式

接口也可以直接提供资源 ID。例如，想获得一份随机奖励，可以使用战利品表 `demo:item/reward`，由战利品表决定生成什么物品。

| 类型 | 提供的功能 | 示例 ID |
| --- | --- | --- |
| [数值提供器](../backend/hard/runtime/number-providers.md) | 计算数值 | `demo:math/damage` |
| [物品修饰器](../backend/hard/runtime/item-modifiers.md) | 修改物品 | `demo:item/set_damage` |
| [战利品表](../backend/hard/runtime/loot-tables.md) | 生成物品 | `demo:item/reward` |
| [结构模板](../backend/hard/runtime/structures.md) | 放置建筑或其他方块布局 | `demo:building/gate` |
| [谓词](../backend/hard/runtime/predicates.md) | 判断条件 | `demo:player/is_ready` |

公开这些接口时，说明使用条件、提供的结果，以及会修改哪些数据、物品或方块。具体使用方式见各类型条目。

检查器无法按命名约定识别这些接口时，可以在 `frank.txt` 中按资源类型补充声明。例如：

```text
context_int_provider demo:math/damage
item_modifier demo:item/set_damage
loot_table demo:item/reward
structure demo:building/gate
predicate demo:player/is_ready
```

命名与引用范围沿用[统一资源规则](../backend/hard/README.md#命名与调用范围)，声明格式见[补充接口声明](../frank/config/README.md#补充接口声明)。
