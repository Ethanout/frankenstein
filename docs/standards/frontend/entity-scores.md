# 实体分数

## 总览

```text
scoreboard objectives add demo.my_class.level dummy    创建记分板
scoreboard players set @s demo.my_class.level 10       设置执行者的等级
```

## 实体分数

由实体持有的记分板分数被称为实体分数，用于保存该实体的属性、状态或计时器。

记分板名写成 `模块.类.项`。如：

```mcfunction
scoreboard objectives add demo.my_class.level dummy
scoreboard objectives add demo.my_class.exp dummy
```

实体本身是分数持有者，模块、类和数据项写在记分板名中。

保存字段自身的值时，记分板名写成 `模块.类`。例如，`@s demo.role` 可以保存当前玩家的角色编号。

## 和假玩家分数的区别

实体分数分别保存在各个实体上，例如每个玩家都有自己的等级。假玩家分数则用来做临时计算、提供方法的输入和输出，或保存整个模块共用的数据。例如：

```text
score @s demo.my_class.level     执行者的等级
score my_class.level demo        方法间传递的等级
score #exp demo                  方法内的临时经验值
```

假玩家分数的命名和调用范围见[假玩家分数](../backend/soft/scoreboard.md)。

## 有效期

实体分数需要保存多久、何时重置或删除，由数据用途决定。例如，玩家等级可以跨 tick 保存，记分板仍命名为 `demo.my_class.level`。

## trigger

玩家手动输入的 `/trigger` 记分板可以使用短名，如 `menu`，在 `frank.txt` 中登记：

```text
trigger menu
```

使用同一个短名的包，需要共同约定这个记分板的用途。

## 显示给玩家的记分板

侧边栏、玩家列表和名字下方的记分板用于展示数据。内部假玩家分数放在模块记分板上；确需共用时，内部假名以 `#` 开头。

## 其他

同一数据改存 NBT 或 storage 时，沿用[字段的数据名称](../general/fields.md#同一数据换位置保存)。

---

严格条文：[C1、C2、C22](../reference/rules.md)
