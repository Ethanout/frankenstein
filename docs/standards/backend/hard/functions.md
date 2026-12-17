# 函数

## 总览

```text
data/demo/function/
├── __load__.mcfunction                     魔法方法：初始化入口
├── __tick__.mcfunction                     魔法方法：全局每 tick 入口
└── my_class/                               类（字段）：类名为 my_class
    ├── method.mcfunction                   公开方法：可供其他类调用
    ├── method/
    │   └── process.mcfunction              中间过程：仅由 method 调用
    ├── __private.mcfunction                私有方法：仅由 my_class 及其子类调用
    ├── __tick__.mcfunction                 魔法方法：由 demo:__tick__ 分发调用
    ├── __etick__.mcfunction                逐实体 tick：由 demo:__tick__ 分发调用
    ├── __5tick0__.mcfunction               降频 tick：在每 5 tick 的第 0 帧运行
    └── __prefix_tick_suffix__.mcfunction   带前后缀的特殊 tick

data/demo/tags/function/my_class/method.json  封装接口：面向外部调用者的函数标签
```

## 类（字段）

在数据包中，`function/` 目录下第一层的文件夹称为**类**。一个类对应一个文件夹，将该对象相关的函数集中在一起：

```text
data/demo/function/
├── __tick__.mcfunction
└── my_class/                      类（字段），类名为 my_class
    ├── method.mcfunction
    ├── method/
    │   └── process.mcfunction
    ├── __private.mcfunction
    └── __tick__.mcfunction
```

类是“字段”在函数目录中的体现（字段还可以包含谓词、战利品表等其他资源，详见[字段](../../general/fields.md)）。不属于任何类的全局入口函数（如 `__load__`、`__tick__`）直接放在 `function/` 根目录下。

### 类的从属关系

类名用点号表示[从属关系](../../general/fields.md#属性和从属)。例如，`my_class.sub` 从属于 `my_class`，前者称为**子类**，后者称为**父类**。两个文件夹都直接放在 `function/` 根目录下。

```text
data/demo/function/
├── my_class/
└── my_class.sub/                  从属于 my_class
```

子类可以调用父类的私有方法，但不能直接读写父类的类内变量（`my_class.__a`）。

#### 避免子类膨胀

拆分子类会增加类的数量和跳转层级。为了在可维护性与解耦之间保持平衡，**没有被多个类引用的子类，应当优先收归为调用方方法的中间过程**（如果仅被同一个类的多个方法引用，则优先提取为该类的私有方法），不单独建立子类。该要求在 0–2 级检查中提供信息提示（information），在 3 级检查中给出警告（warning）。

例如，如果 `material.properties` 下的 `refresh`、`layer` 等函数仅被 `material/classify` 引用，没有被其他类调用，应优先改为 `material/classify` 的中间过程：

```text
# 不推荐：仅被单个类的方法引用，导致子类膨胀
data/demo/function/
├── material/
│   └── classify.mcfunction
└── material.properties/
    ├── refresh.mcfunction
    └── layer.mcfunction

# 推荐：收归为调用方方法的中间过程
data/demo/function/
└── material/
    ├── classify.mcfunction
    └── classify/
        ├── refresh.mcfunction
        └── layer.mcfunction
```

## 方法

直接位于类文件夹第一层的函数称为**方法**。除魔法方法外，普通方法分为**公开方法**和**私有方法**两类：

```text
data/demo/function/
└── my_class/
    ├── method.mcfunction          公开方法：可供其他类调用
    └── __private.mcfunction       私有方法：仅限本类及子类内部调用
```

### 公开方法

公开方法是不带下划线前缀的普通方法，包内的其他类可以直接调用。其他数据包能否调用，取决于包文档是否将它列为公开接口。

公开方法的文件入口有两种写法：
1. 同名文件：`data/demo/function/my_class/method.mcfunction`（调用 `demo:my_class/method`）
2. 空名文件：`data/demo/function/my_class/method/.mcfunction`（调用 `demo:my_class/method/`）

同一个项目必须统一采用其中一种写法，不得混用。对于无法按默认命名规则识别的公开方法，可以在 [frank.txt](../../frank/config/README.md#补充接口声明) 中补充声明。

### 私有方法

类文件夹下以双下划线开头（且不属于魔法方法）的函数称为**私有方法**，例如 `__private.mcfunction`（注意：单个下划线 `_` 开头不表示私有方法）。

私有方法只能被**同一个类内部的方法**或**该类的子类**调用，作用相当于类内多个方法共用的辅助过程：

```text
data/demo/function/
├── my_class/
│   ├── method.mcfunction          公开方法
│   ├── other_method.mcfunction    公开方法
│   └── __private.mcfunction       私有方法：method 和 other_method 均可调用
└── my_class.sub/
    └── method.mcfunction          子类方法：也可调用 my_class/__private
```

当本类的多个方法需要共用同一段子逻辑时，应将其提取为私有方法。私有方法也可以像公开方法一样拥有自己的中间过程目录：

```text
data/demo/function/
└── my_class/
    ├── __private.mcfunction
    └── __private/
        └── private_process.mcfunction
```

#### 注意私有方法的副作用

由于私有方法会在本类其他方法的执行中途被调用，如果随意修改临时变量或接口数据，很容易干扰调用方的状态。编写私有方法时应遵循以下约定：
- **保护调用方的临时变量**：私有方法返回前，必须保证调用方仍需使用的 `#` 临时分数和 `temp` 存储数据不被破坏。私有方法内部做临时计算时，优先使用 `##` 强制临时变量；如果确需修改 `#` 临时变量或 `temp` 数据，应先保存原值并在返回前恢复。
- **避免调用公开方法**：私有方法只应处理内部公共逻辑，不应反过来调用公开方法，也不应意外改写接口变量或长期数据。
- **写明副作用**：将私有方法会修改的数据和副作用清晰地记录在头文档中。

### 方法数量

每个类下的方法总数不应超过 12 个。如果方法过多，说明该类承担的职责过杂，可以通过以下两种方式拆分：
1. **收归为中间过程**：只被某一个方法调用的辅助函数，移入该方法的同名子目录中（如将 `dish/cook_check` 改为 `dish/cook/check`）。
2. **拆分为子类**：围绕某一具体子对象、且会被多个类复用或需独立承载职责的一组方法，独立为子类文件夹（如将 `dish/plate_add`、`dish/plate_remove` 拆为 `dish.plate/add`、`dish.plate/remove`）。如果拆分后的子类没有被多个类引用，仍应优先收归为中间过程或私有方法。

拆分前：

```text
data/demo/function/
└── dish/
    ├── cook.mcfunction
    ├── cook_check.mcfunction      仅由 cook 调用 → 改为中间过程 dish/cook/check
    ├── serve.mcfunction
    ├── plate_add.mcfunction       仅与盘子有关 → 拆为子类 dish.plate/add
    └── plate_remove.mcfunction    仅与盘子有关 → 拆为子类 dish.plate/remove
```

拆分后：

```text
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

方法名应当直观反映其操作或修改的数据，常用命名格式包括 `modify_<目标>` 或 `<来源>_to_<目标>`：

```text
item/modify_abc            修改 storage demo:io item.abc
item/score_to_abc          将假玩家分数 score item.abc demo 复制到 storage demo:io item.abc
item/this_score_to_abc     将实体分数 score @s demo.item.abc 复制到 storage demo:io item.abc
```

其中，`this_score` 指当前执行者的实体分数，`score` 指假玩家分数，`store` 指 `storage`，`this` 指当前执行者或方块的 NBT。

## 中间过程

位于与方法同名的子文件夹下的函数，称为该方法的**中间过程**。中间过程只能被它所属的方法（以及该方法的其他中间过程）调用：

```text
data/demo/function/my_class/
├── method.mcfunction
└── method/
    ├── process.mcfunction          中间过程，仅限 demo:my_class/method 内部调用
    └── process_step.mcfunction     中间过程，仅限 demo:my_class/method 内部调用
```

中间过程不能脱离所属入口单独存在。例如，如果存在 `demo:my_class/method/process`，则包内必须存在对应的主入口——可以是函数 `demo:my_class/method`、封装接口标签 `#demo:my_class/method`，或是触发回调的进度/附魔 `demo:my_class/method`。

除函数外，其他资源也可以作为某个方法的中间过程。例如方块标签 `data/demo/tags/block/ray/step/intangible.json`（`#demo:ray/step/intangible`）就属于方法 `demo:ray/step` 的中间过程，只供该方法内部使用（详见[资源标签](resource-tags.md)）。

### 中间过程的过程

中间过程需要继续细分时，不再新建更深一层的子文件夹，而是直接在原过程名后用 `_` 或 `.` 拼接新名称，保持在同一层目录中：

```text
demo:my_class/method/process/step   # 错误：不应再新建第四层目录
demo:my_class/method/process_step   # 正确：用下划线拼接
demo:my_class/method/process.step   # 正确：用点号拼接
```

中间过程按实际用途命名（例如包含循环逻辑的过程可带上 `loop`）。

**例外情况**：如果第三层目录中存在超过三个内部实现几乎完全相同、仅局部参数不同的重复文件（例如宏展开或二分查找穷举），为了避免同层文件过多影响阅读，允许增设第四层目录：

```text
demo:my_class/method/macro
demo:my_class/method/macro/0
demo:my_class/method/macro/1
demo:my_class/method/macro/2
```

## 魔法方法

**魔法方法**是可以由子类覆盖，或由游戏自动执行的方法，写作 `__<名称>__`。

例如，`demo:role.knight/__set__` 可以覆盖 `demo:role/__set__`。父类先执行所有职业共用的命令，再根据玩家的职业调用子类的同名方法。具体写法见[子类覆盖](../../general/magic-methods.md#子类覆盖)。

游戏通过 load、tick、进度和附魔等机制执行魔法方法。进度与附魔的回调见[带回调的资源](callbacks.md)。

### load 和 tick

最常用的全局魔法方法是初始化入口 `__load__.mcfunction` 和每 tick 入口 `__tick__.mcfunction`，直接放在 `data/<命名空间>/function/` 根目录下。

向原版的 `data/minecraft/tags/function/load.json` 和 `tick.json`（或 Lantern Load 标签）登记时，只应登记根目录的全局入口：

```json
{"values": ["demo:__load__"]}
```

```json
{"values": ["demo:__tick__"]}
```

各类负责初始化或周期更新的入口也是魔法方法，名称必须保留前后双下划线。例如，根目录的 `__tick__` 可以这样调用各类的入口：

```mcfunction
#> demo:__tick__
function demo:my_class/__tick__
execute as @e at @s run function demo:another_class/__etick__
```

同一个类尽量只设一个 tick 入口。需要按不同周期运行时，在入口里判断时间，再调用相应的中间过程。详见 [tick 变体](../../general/magic-methods.md#tick-变体)。

## 接口

对外提供功能的入口称为**接口**。除函数外，数值提供器、物品修饰器、战利品表等资源也可以直接作为接口（见[其他数据包资源 · 资源作为公开接口](resources.md#资源作为公开接口)）。函数接口分为**普通接口**和**封装接口**两类。

### 普通接口

调用方先按照约定把输入数据写入指定位置（如 `storage demo:io` 或接口分数），再直接调用公开方法。这种直接调用公开方法的入口称为**普通接口**：

```mcfunction
data modify storage demo:io my_class.input set value 1
function demo:my_class/method
```

### 封装接口

**封装接口**是在公开方法外层提供的一层便捷调用入口，负责校验输入数据的合法性、从 `storage <module>:stat` 补齐缺失的默认参数，再调用一个或多个公开方法。

封装接口推荐使用函数标签形式（也可配置为 `api/` 目录或单下划线前缀，详见[封装接口检查配置](../../frank/config/README.md#封装接口检查配置)）：

```mcfunction
# 调用函数标签形式的封装接口
function #demo:my_class/method {input:1}
```

封装接口的命名与实现规则如下：
- **单方法封装**：如果只封装某一个公开方法，建议使用与该方法相同的命名空间和路径（如用 `#demo:my_class/method` 封装 `demo:my_class/method`）。
- **多方法组合**：如果一个封装接口按先后顺序组合调用了多个公开方法（例如先调用 `demo:player/add_exp` 再调用 `demo:player/add_coins`），则按整体功能为其命名（如 `#demo:player/reward`）。
- **默认参数与公共校验**：封装接口的默认输入模板统一存放在 `storage <module>:stat` 中；多个封装接口共用的输入校验逻辑，可提取为类的私有方法（如 `__handle_input`）。
- **调用范围**：`#demo:my_class/method` 可以调用的内部函数，与公开方法 `demo:my_class/method` 相同。这个同名方法可以不存在。两者对其他包的开放范围由[包文档](../../general/collaboration.md#公开接口)分别声明。

### 事件标签

名称带有前后双下划线的函数标签（如 `#demo:my_class/__join__` 或 `#demo:__join__`）表示**事件（或钩子）标签**，而不是封装接口：

```text
#demo:my_class/method       封装接口：仅供本包维护，其他包不得向其中添加函数
#demo:my_class/__join__     事件标签：允许其他包定义同名标签来挂载回调函数
#demo:__join__              事件标签：允许其他包定义同名标签来挂载回调函数
```

## 临时变量的有效范围

以单 `#` 开头的临时分数（如 `#a`）以及 `storage <module>:temp` 中的临时数据，只在**当前方法、本方法的中间过程以及同类的私有方法**内部有效。一旦调用了其他普通方法（无论属于本类还是其他类），调用前写入的临时数据即视为失效，调用返回后不得继续读取：

```mcfunction
#> demo:my_class/method
scoreboard players set #a demo 1
function demo:my_class/method/process           # 调用中间过程：#a 仍然有效
function demo:my_class/__private                # 调用同类私有方法：#a 仍然有效
function demo:my_class/other_method             # 调用其他方法：#a 失效
scoreboard players operation #b demo = #a demo  # 错误：#a 已经失效，不可继续读取
```

因此：
- **跨方法传递参数**：应使用接口变量（`score my_class.x demo` 或 `storage demo:io my_class`），不得把调用方的 `#a` 当作输入传给其他方法。
- **跨调用保留临时值**：如果某个临时值在调用其他方法后仍需使用，应在调用前将其压入 `storage demo:ins my_class` 栈中，待调用返回后再取回并移除栈顶项：

```mcfunction
data modify storage demo:ins my_class append value {}
execute store result storage demo:ins my_class[-1].a int 1 run scoreboard players get #a demo
function demo:my_class/other_method
execute store result score #a demo run data get storage demo:ins my_class[-1].a
data remove storage demo:ins my_class[-1]
```

以双 `##` 开头的强制临时变量（如 `##a`）在调用**任何**函数（包括本方法的中间过程）后都会立即失效。日常开发中一般使用单 `#` 的临时变量即可。

## 其他

- **同名公开方法与魔法方法**：如果同一类内同时存在 `whatever` 和 `__whatever__`，两者的功能、返回值和副作用必须完全一致。
- **魔法方法兼作私有入口**：魔法方法默认视为跨方法调用（会使调用方的临时变量失效）。如果某个魔法方法同时作为本类内部的私有入口使用，必须在类文档中写明；写明后，同类方法调用它时按私有方法规则保留临时变量。
- **子类的访问边界**：子类可以调用父类的私有方法，但不能直接读写父类的类内变量（`my_class.__a`）。
- **跨包调用边界**：其他数据包只能调用本包已声明公开的接口，详见[协作](../../general/collaboration.md)。

---

严格条文：[N6–N18、N20、N21、N23–N27、N31–N34、N38、N39、V7–V13、V17、V18](../../reference/rules.md)
