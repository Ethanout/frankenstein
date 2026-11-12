# 注释与换行

## 总览

```frank
# 读取输入值。
x = score(@s demo.my_class.x)
(
    x >= 0
    and x <= 46340
)
```

Markdown 使用 `frank` 代码块。写进函数的方式见[头文档](README.md)。

## 直接写说明

可以把自然语言说明和表达式写在不同的行上。工具自动识别时，每次尝试解析一条完整的逻辑行：解析成功后，检查名称、类型和条件；解析失败的内容，则保留为说明。

一条表达式写在括号内时，可以分成多行；这些行仍作为一个整体解析。疑似笔误和明确检查的处理见[形式化检查](checking.md#自动识别与明确检查)。

## 注释

`#` 表示从这里到行尾都是注释。需要写多行注释时，每行都加上 `#`。例如：

```frank
# 伤害值。
damage = storage(demo:io my_class.damage)  # 保留调用前的值。
damage >= 0
```

字符串、选择器、记分项名和 NBT 路径内部的 `#` 按位置参数解释。如 `score(#damage demo)` 中的 `#damage` 是记分项名。

`//` 是向下取整除法。嵌入的 Python 代码使用 Python 的注释和字符串语法。

## 括号与换行

括号成对嵌套。括号内可以换行，括号外的换行结束表达式。续行放在括号内，建议缩进四个空格，闭括号与表达式起始位置对齐。如：

```frank
score(
    @s
    demo.my_class.x
)
```

虽然分成了多行，这里仍然只有两个参数：选择器 `@s` 和记分板名 `demo.my_class.x`。选择器和 NBT 路径内部，则沿用 Minecraft 本身的空格、换行和括号规则。

检查括号配对时，frank 表达式、字符串、位置参数和嵌入的 Python 各自按自己的语法解析。

## 其他书写约定

### 名称

名称由英文字母、数字和下划线组成，首字符为字母或下划线。同一片段中先定义后使用，每个名称只定义一次。

以下名称保留给语言语法和内置类型：

```text
true false and or not
score storage entity block tag exists abs
add_type py python py_def
any bool str string int real float complex quaternion
list tuple dict set frozenset bytes bytearray memoryview range slice object type
np
```

这些保留名称，以及其他已经提供的内置类型名，不能另作普通名称或自定义类型名。普通名称和自定义类型名仍按上述字符规则书写。NumPy 类型没有名称冲突时，可以写 `float32`，也可以写 `np.float32`。

数据位置中的名称和点号按 Minecraft 规则解释。自定义类型的注册见[类型补充](types.md#自定义类型)。

### 数值与字符串

`true`、`false` 表示布尔值。整数和有限小数使用十进制，如 `12`、`0.5`；前面的 `+`、`-` 是运算符。

字符串使用双引号，转义使用 JSON 写法，如 `"player"`、`"line\nnext"`。普通字符串写在一行，多行说明直接分行或逐行加 `#`。

复数和四元数字面量待定。

### 运算符

运算符取最长匹配，如 `!=` 作为一个运算符。优先级见[常用写法](expressions.md#运算优先级)。

