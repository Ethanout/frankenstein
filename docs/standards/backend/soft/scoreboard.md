# 假玩家分数

## 总览

```text
my_class.x      demo    接口变量（仅当前 tick 有效）
my_class.__a    demo    类内变量（仅本类内部使用，当前 tick 有效）
my_class.__n__  demo    跨 tick 接口变量（长期保存）
result          demo    通用变量（不属于任何字段，当前 tick 有效）
__id__          demo    跨 tick 通用变量（长期保存）
#a              demo    临时变量（调用其他方法后失效）
##a             demo    强制临时变量（调用任意函数后失效）
16              demo    数字常量（只读，值为 16）
```

## 模块记分板

与命名空间同名的记分板称为**模块记分板**（例如 `demo` 模块使用记分板 `demo`）。本模块所有的后台假玩家变量和数字常量都集中存放在这一个记分板上：

```mcfunction
scoreboard objectives add demo dummy
scoreboard players set my_class.x demo 3
scoreboard players set 16 demo 16
```

由于记分板名已经标明了模块归属，记分项（假玩家名）直接用来表达变量所属的类、数据项名称以及变量的作用域类型（如 `#`、`__` 等前缀）。

### 例外

如果需要创建额外的常量记分板、供玩家使用的 `/trigger` 记分板，或访问其他公共库提供的登记记分板，需要在 `frank.txt` 中显式声明：

```text
const demo.const       额外的常量记分板（仅用于兼容旧项目，一般不建议使用）
trigger menu           供玩家手动执行的 /trigger 短名记分板
extern load.status     其他库提供的外部登记记分板
```

## 接口变量

假名格式为 `<类>.<项>` 的变量称为**接口变量**，主要用于向方法传递输入参数、接收输出结果，或在方法之间传递数据：

```mcfunction
scoreboard players set class_a.x demo 10
scoreboard players set class_a.y demo 20
function demo:class_a/add

scoreboard players set class_b demo 42
function demo:class_b/sqrt
```

上例中，`class_a.x` 和 `class_a.y` 是 `class_a/add` 的输入参数；`class_b` 直接使用类名，代表该字段自身的值，作为 `class_b/sqrt` 的输入。

一个方法具体读取哪些接口变量、将结果写到哪里，由该方法的接口文档约定。普通接口变量只在当前 tick 内有效，不可跨 tick 读取。对外公开的接口变量也可以在假名前加上 `$`（如 `$class_a.x`），其有效范围与普通接口变量相同。

## 类内变量

假名格式为 `<类>.__<项>`（数据项前带双下划线）的变量称为**类内变量**，只允许本类的方法及其中间过程直接读写：

```mcfunction
#> demo:my_class/method
scoreboard players set my_class.__a demo 1
```

子类虽然可以调用父类的私有方法，但**不能**直接读写父类的类内变量；如果子类需要使用相关状态，应通过调用父类的方法来访问。普通类内变量同样只在当前 tick 内有效。

## 跨 tick 变量

后台假玩家分数默认在当前 tick 结束后失效。如果某个假玩家分数需要跨 tick 长期保存，必须在数据项名称的**前后都加上双下划线**（即 `<类>.__<项>__`）：

```mcfunction
scoreboard players add my_class.__count__ demo 1
scoreboard players operation my_class.__last_tick__ demo = time demo
```

外部方法能否直接读写某个跨 tick 变量，同样遵循该类的接口约定。

注意：前后双下划线的跨 tick 标记**仅适用于后台假玩家分数**；前台的[实体分数](../../frontend/entity-scores.md)和后台的 [storage](storage.md) 本身就按各自的用途决定保留时长，不需要加双下划线。

## 通用变量

不属于任何具体字段（类）的假名变量称为**通用变量**：

```text
result     当前 tick 的通用结果变量
time       当前 tick 的游戏时间
__id__     跨 tick 保存的全局自增 ID 计数器
```

普通通用变量只在当前 tick 有效；需要跨 tick 长期保存时，同样在名称前后加上双下划线（如 `__id__`）：

```mcfunction
scoreboard players add __id__ demo 1
scoreboard players operation @s demo.my_class.id = __id__ demo
```

需要注意：如果某个名称已经被用作字段名（即使该字段只包含数值提供器等非函数资源），那么该名称在模块记分板上代表“该字段自身的值”，不能再当作通用变量使用（详见[字段 · 有字段和没有字段](../../general/fields.md#有字段和没有字段)）。

## 临时变量

以单个 `#` 开头（且不是数字常量）的假名称为**临时变量**，例如 `#a`、`#exp`。

临时变量仅供当前方法、本方法的中间过程以及同类的私有方法内部使用。一旦调用了其他方法，调用前的临时变量即告失效，返回后不能继续读取旧值：

```text
#> demo:my_class/method
scoreboard players set #a demo 1
function demo:my_class/method/process    调用中间过程，#a 仍然有效
function demo:my_class/__private         调用同类私有方法，#a 仍然有效
function demo:my_class/other_method      调用其他方法，#a 失效
```

方法之间传递数据必须使用接口变量，不能把调用方的 `#a` 当作输入传给被调用的方法。临时变量失效后，必须重新赋值或从 `ins` 栈中恢复后才能再次读取。注意像 `temp_a`、`stemp` 这样不以 `#` 开头的名称不属于临时变量，会按普通通用变量处理。

### 强制临时变量

以双 `##` 开头的假名（如 `##a`）称为**强制临时变量**。它的有效范围比 `#a` 更严格：只要调用了**任何**函数（包括本方法的中间过程），`##a` 原来的值就会立即失效。日常开发中一般使用单 `#` 的临时变量即可；编写私有方法时，可以使用 `##` 变量来避免覆盖调用方的 `#` 临时变量。

## 常量

模块记分板上的数字常量直接以数值本身作为假名（前面也可以加 `#`）：

```mcfunction
scoreboard players set 16 demo 16
scoreboard players set -1 demo -1
scoreboard players set #16 demo 16
scoreboard players operation #x demo *= 16 demo
```

数字常量在初始化时设置好分数，运行期间作为只读数据使用，不得修改其数值。

## tick 结束

当前 tick 结束时，除数字常量和带有 `__<项>__` 跨 tick 标记的变量外，模块记分板上的接口变量、类内变量、普通通用变量和临时变量全部失效，不得在下一 tick 中直接读取旧值。

## 显示给玩家的记分板

数据包内部的假玩家分数应存放在模块记分板上，不要存放在用于侧边栏、玩家列表或头顶下方展示的记分板中。如果确需在展示记分板上存放内部假名，假名必须以 `#` 开头。

## 其他

- **回调变量**：供回调函数读取的数据存放在接口变量中（如 `ray.distance demo`），其有效期规则见[返回值、宏与回调 · 回调中的变量](../hard/contracts.md#回调中的变量)。
- **临时值保存**：需要在调用其他方法后恢复的临时变量，可在调用前存入 `storage demo:ins my_class`，写法见[函数 · 临时变量的有效范围](../hard/functions.md#临时变量的有效范围)。
- **实体分数**：绑定在实体上的分数命名规则见[实体分数](../../frontend/entity-scores.md)。

---

严格条文：[V1–V6、V14、V19、S24、C22](../../reference/rules.md)
