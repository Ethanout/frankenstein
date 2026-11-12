# 函数

## 总览

```text
data/demo/function/
├── __tick__.mcfunction                     自动方法。依靠游戏内部机制触发。
└── my_class/                               类（字段）。类名为 my_class
    ├── method.mcfunction                   方法。可以给其他函数调用
    ├── method/
    │   └── process.mcfunction              中间过程。只有 method 能调用
    ├── __private.mcfunction                私有方法。只有 my_class 类里的方法能调用
    ├── __tick__.mcfunction                 自动方法。被 `demo:__tick__` 函数调用。
    ├── __etick__.mcfunction                逐实体tick。被 `demo:__tick__` 函数调用。
    ├── __5tick0__.mcfunction               降频tick。表示在每 5 tick 中的第 0 帧运行一次。被 `demo:__tick__` 函数调用。
    └── __prefix_tick_suffix__.mcfunction   特殊tick。被 `demo:__tick__` 函数调用。

data/demo/tags/function/my_class/method.json  封装接口。可以给别的包用
```

## 自动方法

依靠游戏内部机制触发的函数被称为自动方法。如 load 和 tick 函数、只能在聊天框运行的函数、只能在命令方块中运行的函数等等。

此外，在实践中的一些常用函数也被称为自动方法。如创建实例、删除实例等等。

自动方法可使用前后双下划线标识。

### load 和 tick
在实践中，load 和 tick 函数是最常用的自动方法，放在 `data/命名空间/function/` 下，一般为 `__load__.mcfunction` 和 `__tick__.mcfunction`。

可选择在 `data/minecraft/tags/function/` 下创建 `load.json` 和 `tick.json`：
```
# load.json
{"values":["命名空间:__load__"]}

# tick.json
{"values":["命名空间:__tick__"]}
```
也可以不在原版函数标签中注册，改为使用 Lantern Load 或自然语言文档说明。

同一类的周期逻辑尽量集中在一个 `__tick__` 或 `__etick__` 中。其他周期也在其中判断，多条命令可拆为中间过程，便于以后增加其他周期的逻辑，见[自动方法一览](../../general/auto-methods.md#tick-变体)。

#### load 和 tick 的传染性
`__load__` `__tick__` 方法的命名具有传染性。

由最外层的 `__tick__` 所分发的 tick 函数，命名也需要带上双下划线。`__load__`函数同理。如：
```
#> demo:__tick__
# 这里调用的 tick 都需要带上双下划线
function demo:my_class/__tick__
execute as @e at @s run function demo:another_class/__etick__
```

### 其他自动方法
由进度、附魔等触发的函数，以及 `__new__`、`__del__` 这类惯例名，见[自动方法一览](../../general/auto-methods.md)。

## 类（字段）
在数据包中，处于 `function` 下第一层的文件夹被称为类。
如：
```
data/demo/function/
├── __tick__.mcfunction
└── my_class/                      类（字段）。类名为 my_class
    ├── method.mcfunction
    ├── method/
    │   └── process.mcfunction
    ├── __private.mcfunction
    └── __tick__.mcfunction
```
类也可被称为字段。字段的范围比类更大，详见[字段](../../general/fields.md)。

一个类就是一个文件夹。要找某个东西相关的函数，只看它的文件夹。

### 继承
类名中用点号表示继承。如 `my_class.sub` 是 `my_class` 的子类：
```
data/demo/function/
├── my_class/
└── my_class.sub/                  继承 my_class
```
子类可以调用父类的私有方法。

## 方法
处于类文件夹下第一层的函数被称为方法。

普通方法可分为两种：公开方法和私有方法。
如：
```
data/demo/function/
└── my_class/
    ├── method.mcfunction                   公开方法。可以给其他函数调用
    └── __private.mcfunction                私有方法。只有 my_class 类里的方法能调用
```

### 公开方法
公开方法允许其他类调用；是否允许其他包调用，由包文档声明。检查器无法按命名约定识别的接口，可在 [frank.txt](../../frank/config/README.md#补充接口声明) 中补充声明。

公开方法有两种组织形式：
```
data/demo/function/my_class/method.mcfunction
```
或
```
data/demo/function/my_class/method/.mcfunction
```
一个项目中只能选择其中一种形式，不可混用。

### 私有方法
类文件夹下，除自动方法外，以双下划线开头的函数，被称为私有方法。

私有方法只能被同一个类内的其他方法调用，或被同一个类的子类调用，其用途类似“公共中间过程”。如：
```
data/demo/function/
├── my_class/
│   ├── method.mcfunction                   公开方法
│   ├── other_method.mcfunction             公开方法
│   └── __private.mcfunction                私有方法。method 和 other_method 都能调用
└── my_class.sub/
    └── method.mcfunction                   子类的方法。也能调用 my_class/__private
```
多个方法共用的中间过程，可写成私有方法。见[中间过程](#中间过程)。

私有方法也可以有自己的中间过程，构造和公开方法完全相同。如：
```
data/demo/function/
└── my_class/
    ├── __private.mcfunction
    └── __private/
        └── private_process.mcfunction
```

类外的函数要用本类的功能，只能调用公开方法。

#### 注意私有方法的副作用
私有方法会被同一个类内的其他方法调用，很容易造成混乱。可以按以下几条建议进行：
- 减少副作用，尽可能不要修改单个 `#` 开头的临时变量。可以使用强制临时变量，如 `##frag_var`，来替代。如实在需要修改临时变量，可先将其保存到命令存储，返回前再恢复。
- 在保证可读性的前提下，将副作用尽可能详尽、清晰地写进头文档中。
- 尽量不调用公开方法。

### 方法数量
一个类的方法不超过 12 个。超过说明这个类管的事太杂，需要拆分。一共有两种拆法。1.改为中间过程，2.拆成子类。如：
```
data/demo/function/
├── dish/
│   ├── cook.mcfunction
│   ├── cook_check.mcfunction        只给 cook 用。收成 cook 的中间过程 → dish/cook/check
│   ├── serve.mcfunction
│   ├── plate_add.mcfunction         只和盘子有关。拆出子类 → dish.plate/add
│   ├── plate_remove.mcfunction      → dish.plate/remove
│   └── ...
```
拆后：
```
data/demo/function/
├── dish/
│   ├── cook.mcfunction
│   ├── cook/
│   │   └── check.mcfunction
│   └── serve.mcfunction
└── dish.plate/
    ├── add.mcfunction
    └── remove.mcfunction
```

### 方法名
方法名可以写明它改了什么数据。如：
```
item/modify_abc            修改 storage demo:io item.abc
item/score_to_abc          score item.abc demo  →  storage demo:io item.abc
item/this_score_to_abc     score @s demo.item.abc  →  storage demo:io item.abc
```
`this_score` 是执行者的分数，`score` 是假玩家分数，`store` 是 storage，`this` 是执行者或方块的 NBT。

## 中间过程
处于与方法同名的文件夹下的函数被称为该方法的中间过程。中间过程只能被它的方法调用。
如：
```
data/demo/function/my_class/
├── method.mcfunction
└── method/
    ├── process.mcfunction          中间过程，只能被 `demo:my_class/method` 调用
    └── process_step.mcfunction     中间过程，只能被 `demo:my_class/method` 调用
```

资源标签也可以作为方法的中间过程。例如：
```text
data/demo/function/ray/step.mcfunction             方法
data/demo/tags/block/ray/step/intangible.json       step 使用的方块标签
```
`#demo:ray/step/intangible` 只供 `demo:ray/step` 及其中间过程使用。标签路径最多三层，其他写法见[资源标签](resource-tags.md)。

中间过程不能凭空出现，有中间过程就一定有它的方法、封装接口或特性（如进度，附魔等）。
比如，有函数 `demo:my_class/method/process`，就一定会有函数 `demo:my_class/method`、封装接口 `#demo:my_class/method`，或进度/附魔 `demo:my_class/method`。

### 中间过程的过程
中间过程的过程不再开子文件夹。再拆分时用 `_` 或 `.` 接在原名后面：
```
demo:my_class/method/process/step   # 错误写法
demo:my_class/method/process_step   # 正确写法
demo:my_class/method/process.step   # 正确写法
```

中间过程按它的实际用途起名，有循环的可带 `loop`。

例外：第三层的重复文件（内部实现几乎完全相同，仅几个局部发生变化的文件）超过三个，影响阅读时，可以开第四层。如宏穷举：
```
demo:my_class/method/macro
demo:my_class/method/macro/0
demo:my_class/method/macro/1
demo:my_class/method/macro/2
...
```

## 接口

接口也可以通过数值提供器、物品修饰器、战利品表、结构模板等资源提供，见[其他接口形式](../../misc/resource-interfaces.md)。下面说明函数的普通接口和封装接口。

### 普通接口

直接调用公开方法时，由调用者准备输入。这种调用入口称为普通接口。例如：

```mcfunction
data modify storage demo:io my_class.input set value 1
function demo:my_class/method
```

### 封装接口

封装接口是面向使用者的调用入口，有多种组织形式。推荐使用标签作为封装接口。更多形式见[封装接口配置](../../frank/config/wrapper-interfaces.md)。

一个封装接口可以只调用一个公开方法，也可以按功能需要，组合多个公开方法。

只封装一个公开方法时，推荐与该方法使用相同的命名空间和路径，方便查找和对照。如：
```
data/demo/tags/function/my_class/method.json        调用 `demo:my_class/method`
```

封装方法需要保证输入的合规性，并尽可能保证调用方便：
```mcfunction
# 函数标签形式的封装接口
function #demo:my_class/method {input:1}
```

封装接口也可以按整体功能另取名称。例如，`#demo:player/reward` 可以先调用 `demo:player/add_exp`，再调用 `demo:player/add_coins`，用一次调用完成奖励发放。

公共接口的默认输入模板必须存储在 `storage demo:stat` 中。

多个封装接口时常会有共用的输入处理，可提成私有方法 `__handle_input`。

判断封装接口可以调用哪些函数时，去掉标签名前的 `#`，将它视为对应位置的公开方法。例如，`#demo:class/a` 按 `demo:class/a` 判断调用权限，不要求 `demo:class/a` 这个函数实际存在。

### 事件标签
前后双下划线的函数标签是事件。如 `#demo:my_class/__join__`，`#demo:__join__`：
```
#demo:my_class/method       封装接口。别的包不能往里加函数
#demo:my_class/__join__     事件。别的包可以定义同名标签来添加函数
#demo:__join__              事件。别的包可以定义同名标签来添加函数
```

## 临时变量的有效范围
调用其他方法后，`#a` 这类临时分数会失效。`storage demo:temp` 同理。如：
```
#> demo:my_class/method
scoreboard players set #a demo 1
function demo:my_class/method/process           # 中间过程。#a 有效
function demo:my_class/__private                # 私有方法。#a 有效
function demo:my_class/other_method             # 其他方法。#a 失效
scoreboard players operation #b demo = #a demo  # 错误写法，#a 失效，不可以再使用
```

给其他方法传值，需要使用接口数据：`storage demo:io my_class` 或 `score my_class.x demo`。

调用后仍需使用的临时值，先存入 `storage demo:ins my_class`，调用后取回：
```
data modify storage demo:ins my_class append value {}
execute store result storage demo:ins my_class[-1].a int 1 run scoreboard players get #a demo
function demo:my_class/other_method
execute store result score #a demo run data get storage demo:ins my_class[-1].a
data remove storage demo:ins my_class[-1]
```
`ins` 是栈。递归时每层 append 一项，返回时 remove。

`##a` 调用任何函数后都失效，包括中间过程。大部分情况用 `#a` 足够。

## 其他
- `whatever` 和 `__whatever__` 同时存在时，功能必须完全相同。
- 自动方法兼作私有入口，要在类文档里写明。不写明时，自动方法默认让临时值失效。
- 子类能调用父类的私有方法，但不能读写父类的类内变量 `my_class.__a`。
- 别的包只能调用你公开的函数。见[协作](../../general/collaboration.md)。

---

严格条文：[N6–N18、N20、N21、N23–N27、N31、V7–V13](../../reference/rules.md)
