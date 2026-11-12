# 假玩家分数

## 总览

```text
my_class.x      demo    接口变量，当前 tick
my_class.__a    demo    类内变量，当前 tick
my_class.__n__  demo    跨 tick 接口变量
result          demo    通用变量，当前 tick
__id__          demo    通用跨 tick 变量
#a              demo    临时变量，调用其他方法后失效
##a             demo    强制临时变量，调用任意函数后失效
16              demo    常量，值为 16
```

## 模块记分板

与命名空间同名的记分板被称为模块记分板。本模块的假玩家变量和常量集中保存在这里。如：

```mcfunction
scoreboard objectives add demo dummy
scoreboard players set my_class.x demo 3
scoreboard players set 16 demo 16
```

模块名放在记分板名中。假名则写明类和数据项，或者用 `#`、`##` 等标记说明变量的用途。

### 例外

额外自定义的常量记分板、供玩家使用的 trigger 短名，或其他库提供的登记位置时，在 `frank.txt` 中声明：

```text
const demo.const       自定义常量记分板，可不遵守常量假名规则。此项旨在兼容不同的规范，一般不建议使用。
trigger menu           玩家 /trigger 短名
extern load.status     其他库提供的登记位置
```

## 接口变量

`类.项` 形式的记分板假名被称为接口变量，主要用于方法的输入和输出，也可以用于方法之间的传值。如：

```mcfunction
scoreboard players set class_a.x demo 10
scoreboard players set class_a.y demo 20
function demo:class_a/add

scoreboard players set class_b demo 42
function demo:class_b/sqrt
```

`class_a/add` 从 `class_a.x` 和 `class_a.y` 读取输入。`class_b` 表示类自身的值，在这里作为 `class_b/sqrt` 的输入。

方法读取哪些变量、把结果写到哪里，由接口说明约定。这些值不可跨 tick 使用。

对外接口可在假名前加 `$`，如 `$class_a.x`，有效范围与 `class_a.x` 相同。

## 类内变量

`类.__项` 形式的假名被称为类内变量，只供本类的方法和中间过程直接访问。如：

```mcfunction
#> demo:my_class/method
scoreboard players set my_class.__a demo 1
```

子类可以调用父类的私有方法，但不能直接读写父类的类内变量。父类的类内变量只能由父类的方法及其中间过程直接使用，也不可跨 tick 使用。

## 跨 tick 变量

需要跨 tick 保存的假玩家分数，在数据项前后加双下划线。如：

```mcfunction
scoreboard players add my_class.__count__ demo 1
scoreboard players operation my_class.__last_tick__ demo = time demo
```

`count` 和 `last_tick` 说明数据的用途，前后双下划线表示这个值需要跨 tick 保存。其他方法读写这类变量时，仍要遵循接口约定。

这套标记用于后台假玩家分数。实体分数和 storage 按各自用途命名。

## 通用变量

没有字段归属的假名被称为通用变量。如：

```text
result     当前 tick 的结果
time       当前 tick 的时间值
__id__     跨 tick 的 ID 计数器
```

普通通用变量不可跨 tick 使用。需要长期保存时，在名称前后加双下划线。例如，下面用 `__id__` 保存持续递增的 ID，并把当前 ID 写到执行者的分数中：

```mcfunction
scoreboard players add __id__ demo 1
scoreboard players operation @s demo.my_class.id = __id__ demo
```

假名与已有字段同名时，表示该字段自身的值。例如，`x` 字段可以只有数值提供器，`x demo` 仍表示它的值，通用变量不能再使用这个名称。字段的组织见[字段](../../general/fields.md#有字段和没有字段)。

## 临时变量

`#` 开头且不是数字常量的假名被称为临时变量。如 `#a`、`#exp`。

临时变量供当前方法及其中间过程使用。调用同类私有方法后，原来的值仍然有效；调用其他方法后，就不能继续读取原来的值。例如：

```text
#> demo:my_class/method
scoreboard players set #a demo 1
function demo:my_class/method/process    中间过程，#a 有效
function demo:my_class/__private         同类私有方法，#a 有效
function demo:my_class/other_method      其他方法，#a 失效
```

方法之间需要传递数据时，使用接口变量。临时值失效后，要重新赋值，或从保存位置恢复后才能读取。`temp_a`、`stemp` 这样的名称没有临时变量标记，按普通变量处理。

### 强制临时变量

以 `##` 开头的假名被称为强制临时变量。调用任何函数后，都不可继续读取它原来的值，包括调用中间过程之后。一般使用 `#a` 这样的临时变量即可。

## 常量

模块记分板上的数字常量，假名就是数值，可带 `#`。如：

```mcfunction
scoreboard players set 16 demo 16
scoreboard players set -1 demo -1
scoreboard players set #16 demo 16
scoreboard players operation #x demo *= 16 demo
```

常量按只读数据使用。

## tick 结束

除标记为跨 tick 保存的变量外，接口变量、类内变量、通用变量和临时变量都不可跨 tick 使用。tick 结束后，常量和已标记的跨 tick 变量仍可使用。这里的约定只针对后台假玩家分数。

## 显示给玩家的记分板

内部假玩家分数放在模块记分板上。确需与侧边栏、玩家列表或名字下方的记分板共用时，内部假名以 `#` 开头。

## 其他

- 回调数据放在接口变量中，如 `ray.distance`，保存位置和有效期见[回调变量](../../misc/callback-variables.md)。
- 需要在调用后恢复的临时值，先保存到 `storage demo:ins my_class`，见[函数](../hard/functions.md#临时变量的有效范围)。
- 实体分数见[实体分数](../../frontend/entity-scores.md)。

---

严格条文：[V1–V6、V14、C22](../../reference/rules.md)
