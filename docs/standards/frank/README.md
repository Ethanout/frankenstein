# frank

`frank` 包含两部分：
1. **函数头文档**：写在 `.mcfunction` 文件开头的结构化注释与伪代码表达式，用于说明函数的用途、输入输出位置以及取值条件。
2. **`frank.txt` 配置文件**：放在数据包根目录下的声明文件，用于指定包版本、检查等级、项目特殊数据位置以及接口识别规则。

这两部分使用各自独立的语法，可按需查阅以下页面：

| 页面 | 内容 |
| --- | --- |
| [头文档格式与快速入门](header/README.md) | 头文档注释格式、文档标签（`@input`、`@output`、`@usage` 等）及入门示例 |
| [表达式语法与运算](header/expressions.md) | 数据位置、名称定义、逻辑条件、数值运算、注释与跨行书写规则 |
| [类型与自定义检查](header/types.md) | 内置类型（`minecraft_int`、`int`、`real` 等）与 Python 自定义类型检查 |
| [形式化检查](header/checking.md) | 工具自动识别规则、三值逻辑与诊断结果说明 |
| [frank.txt 配置与接口识别](config/README.md) | 配置文件声明、封装接口识别模式（`tag`、`api`、`underscore`）与检查等级 |
| [完整指令与调用参考](syntax.md) | 按名称速查 `frank.txt` 全部指令与头文档全部调用的语法格式 |
