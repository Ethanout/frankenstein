# 实体分数

## 总览

```text
scoreboard objectives add demo.my_class.level dummy    创建实体记分板
scoreboard players set @s demo.my_class.level 10       设置当前实体的等级
```

## 实体分数

记录在具体实体（玩家、生物、marker 等）名下的记分板分数称为**实体分数**，常用于保存每个实体各自的属性、状态或计时器。

由于分数持有者已经是实体本身（如 `@s`），模块、类和数据项的名称统一写在记分板名中，格式为 `模块.类.项`：

```mcfunction
scoreboard objectives add demo.my_class.level dummy
scoreboard objectives add demo.my_class.exp dummy
```

如果记分板保存的就是该字段自身的值，记分板名可以直接写成 `模块.类`。例如，`@s demo.role` 可用于直接记录当前玩家的角色编号。

## 和假玩家分数的区别

- **实体分数**：数据分别保存在各个实体上（例如每个玩家都有各自的等级 `@s demo.my_class.level`），每个数据项对应一个单独的记分板。
- **假玩家分数**：本包所有的假玩家变量共用同一个以模块命名的记分板（如 `demo`），用假名区分不同变量，主要用于方法传参、函数内临时计算或保存全局状态：

```text
score @s demo.my_class.level     实体分数：当前执行者自己的等级
score my_class.level demo        假玩家分数：方法之间传递的等级参数
score #exp demo                  假玩家分数：方法内部的临时变量
```

假玩家分数的详细规则见[假玩家分数](../backend/soft/scoreboard.md)。

## 有效期

实体分数的保留时间、何时重置或移除，由该数据项的实际用途决定。需要跨 tick 长期保留的实体分数仍然使用 `demo.my_class.level` 这样的常规名称，不需要像后台假玩家分数那样添加双下划线标记。

## trigger

供玩家在聊天栏手动输入 `/trigger` 触发的记分板，允许使用不带命名空间前缀的短名称（如 `menu`），但需要在 `frank.txt` 中登记：

```text
trigger menu
```

当多个数据包共用同一个 `trigger` 短名称时，各包需要共同约定该记分板的用途与触发规则。

## 显示给玩家的记分板

挂载在侧边栏（`sidebar`）、玩家列表（`list`）或名字下方（`below_name`）的记分板用于向玩家展示数据。数据包内部的假玩家分数应存放在模块记分板上，避免污染展示列表；如果确需在展示记分板上存放内部假名，假名应以 `#` 开头（在 1.20.3+ 中以 `#` 开头的记分项默认不在侧边栏显示）。

## 其他

当同一项数据需要在实体分数、NBT 或 `storage` 之间转换存储位置时，名称写法见[字段 · 同一数据换位置保存](../general/fields.md#同一数据换位置保存)。

---

严格条文：[C1、C2、C22、C25、S22](../reference/rules.md)
