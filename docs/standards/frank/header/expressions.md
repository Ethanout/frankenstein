# 常用写法

需要按名称查找调用和参数时，查看[完整语法参考](../syntax.md#头文档)。本页说明怎样组合这些写法。

## 总览

```text
storage(demo:io my_class.damage)                   数据位置
damage = storage(demo:io my_class.damage)          给值起名
minecraft_int damage = storage(demo:io my_class.damage)  加类型
0 <= damage <= 100                                范围条件
```

只需要列出数据位置时，用第一种写法。后面还要引用这个值时，用第二种写法给它起名；需要说明类型时，再在名称前加上类型。定义了 `damage`，就可以用最后一行说明它的取值范围。

## 数据位置

数据位置包括 [score](../syntax.md#score)、[storage](../syntax.md#storage)、[entity](../syntax.md#entity)、[block](../syntax.md#block)；[tag](../syntax.md#tag) 用于判断实体是否具有指定 tag。参数和语法统一列在参考页。

括号内不同项用空格分开。选择器和 NBT 路径保留 Minecraft 的逗号、引号和括号语法，按目标版本解释。

位置可以单独列出。如：

```frank
storage(demo:io my_class.damage)
score(@s demo.my_class.health)
```

`score(my_class.level demo)` 与正文中的 `score my_class.level demo` 指向同一位置。

## 名称定义

用 `名称 = 表达式` 给值起名。如：

```frank
damage = storage(demo:io my_class.damage)
```

名称始终表示定义时的值。在同一个片段中，先定义名称，再使用它，每个名称只能定义一次。头文档在什么时候读取数据，见[头文档](README.md#用-frank-写数据位置)。

`=` 用于名称定义，`==` 用于相等条件。位置参数中的 `=` 按 Minecraft 语法解释。

## 可选类型

类型写在名称前。省略时按 `any` 处理。如：

```frank
minecraft_int damage = storage(demo:io my_class.damage)
```

`minecraft_int` 表示游戏整数，`int`、`real` 表示精确数学数值。其他 NBT 类型、Python、NumPy 类型和自定义类型见[类型补充](types.md)。

## 逻辑条件

需要说明取值要求时，直接写条件。以下假设 `damage` 已定义：

```frank
0 <= damage <= 100
damage >= 0 and (damage <= 10 or damage == 20)
not (damage == 13)
```

`+`、`-`、`*`、`/` 用于数值运算；`<`、`<=`、`>`、`>=`、`==`、`!=` 用于比较。多个条件用 `and`、`or`、`not` 连接，也可使用等价符号：

```frank
damage >= 0 && (damage <= 10 || damage == 20)
!(damage == 13)
```

`and`、`or`、`not` 只接受布尔条件。数值和字符串不能直接当作真假条件；单独列出的数据位置也只是位置声明。例如，判断伤害是否为正数，要写 `damage > 0`，不能只写 `damage`。

同一片段中，如果把多个布尔条件分别写在不同行上，就表示这些条件都要成立，相当于用 `and` 连接。名称定义和位置声明用于说明数据，不算布尔条件。缺少数据时怎样判断，见[条件与未知结果](checking.md#条件与未知结果)。

## 存在性

`exists(数据位置)` 判断位置是否存在，接受 `score`、`storage`、`entity`、`block`。如：

```frank
exists(storage(demo:io my_class.level))
```

提供了所需游戏状态时，工具可以判断这个位置是否存在：存在就成立，缺失就不成立。如果没有提供判断所需的状态，结果就是未知。记分项已经存在、分数只是 `0` 时，仍然算存在。

## 运算细节

### 数值运算

`int`、`real` 按精确数学值计算，保留整数、有限小数和分数的精确值，相等比较使用精确值。

`/` 表示除法，`//` 表示向下取整除法，`%` 满足 `a == (a // b) * b + a % b`，其中 `b` 非零。`abs(x)` 返回绝对值。如：

```frank
-7 // 3 == -3
-7 % 3 == 2
```

涉及 `minecraft_int` 时，每一步均按目标版本的记分板整数机制计算，包括加减乘、除法、取模、取整、溢出和失败。`/`、`//` 对应记分板整数除法，`%` 对应记分板取模。如：

```frank
int a = 2147483647
minecraft_int b = 2147483647
a + 1 == 2147483648
b + 1 == -2147483648

real x = 0.1
x + 0.2 == 0.3
```

其他 `minecraft_*` 类型按声明的游戏操作及读写转换计算。`float`、`complex` 使用 Python 规则，`float32`、`int64` 等使用对应 NumPy 版本的精度、舍入、溢出和类型转换规则。嵌入的 Python 代码按 Python 及其库计算。

已知类型不支持某项运算时，工具报告错误。如果缺少游戏运算规则、类型转换规则或工具支持，或者无法精确判断 `real` 条件，就报告“未检查”。检查四元数或自定义类型的运算时，也要有相应的运算规则。

混合类型的待定项见[待补充的运算规则](questions.md#混合类型运算)。

### 运算优先级

以下从高到低排列。同级二元算术运算从左到右结合，括号可改变分组。

| 顺序 | 运算 |
| --- | --- |
| 1 | 括号、数据位置、`exists(...)`、`abs(...)` |
| 2 | 一元 `+`、`-` |
| 3 | `*`、`/`、`//`、`%` |
| 4 | `+`、`-` |
| 5 | `<`、`<=`、`>`、`>=`、`==`、`!=` |
| 6 | `not`、`!` |
| 7 | `and`、`&&` |
| 8 | `or`、`\|\|` |

`&&`、`||`、`!` 分别等价于 `and`、`or`、`not`。混用与、或时，建议用括号明确分组。

`0 <= x <= 46340` 等价于 `0 <= x and x <= 46340`。名称定义中的 `=` 作用于整行。

