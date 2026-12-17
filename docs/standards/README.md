# frankenstein 数据包开发规范

本规范用于 Minecraft Java 版数据包开发，统一约定数据与资源文件的命名、存放位置和调用方式。

## 总览

规范将开发涉及的内容分为以下几个部分：

```text
general/         命名基础、字段、文件组织、跨包协作与世界资源
frontend/        保存在实体、方块、物品和界面上的数据（前台）
backend/hard/    data/ 下的函数、接口契约、进度、谓词等资源文件（后台硬编码）
backend/soft/    运行时使用的假玩家分数与 storage（后台软编码）
frank/           函数头文档与 frank.txt 检查配置
quickstart/      完整示例数据包（Classwar）与讲解
reference/       严格条文汇总与术语表
```

其中，“前台”指直接挂载在游戏实体、方块、物品或界面（队伍、bossbar）上的数据；“后台”指数据包内部用于逻辑实现的资源文件（硬编码）以及假玩家分数和 `storage`（软编码）。

## 阅读建议

初次了解本规范时，可以先结合 [Classwar 示例](quickstart/classwar.md) 查看整体目录与代码风格，再阅读[命名基础](general/naming-basics.md)和[字段](general/fields.md)，之后按实际用到的资源类型查阅对应页面。

需要逐条核对规范要求或开发检查工具时，请直接查阅[规则全文](reference/rules.md)和[术语表](reference/glossary.md)。

## 两层规范

本规范分为“通用规范”和“项目规范”两层：

- **通用规范**（条款编号以 `C` 开头）：约定多个数据包共存与协作时的基本要求，包括命名空间隔离、公开接口说明、版本管理、卸载清理以及世界资源的共用方式。
- **项目规范**（其余条款编号）：进一步约定项目内部的字段划分、变量前缀、`storage` 角色和函数目录结构。在 `frank.txt` 中写入 `import frankenstein` 即表示采用这一层规范。

建议在项目的 README 中写明所采用的规范层级、对应的规范版本（或提交记录），以及项目中另行约定的例外做法。

## 目录

```text
quickstart/                   快速开始与配套数据包
  README.md                    示例索引
  classwar.md                  Classwar 示例说明
  classwar/                    Classwar 数据包源码
general/
  naming-basics.md             命名基础
  fields.md                    字段、属性与从属关系
  file-organization.md         文件组织
  collaboration.md             协作：接口、版本与卸载
  runtime.md                   世界资源、初始化与事件
  magic-methods.md             魔法方法、子类覆盖与游戏触发
  world-entities.md            共用工作实体
frontend/
  README.md                    前台数据总览
  entity-scores.md             实体分数
  nbt.md                       实体、方块和物品 NBT
  entity-tags.md               实体 tag
  attribute-modifiers.md       属性修饰符
  team-bossbar.md              队伍和 bossbar
backend/
  README.md                    后台总览
  hard/
    README.md                  统一资源规则与目录索引
    functions.md               函数（类、方法、中间过程、魔法方法、接口）
    contracts.md               返回值、宏与回调
    resource-tags.md           资源标签
    callbacks.md               带回调的资源（进度与附魔）
    resources.md               其他数据包资源（谓词、战利品表、世界生成等）
  soft/
    README.md                  后台软编码总览
    scoreboard.md              假玩家分数
    storage.md                 命令存储（storage）
frank/
  README.md                    frank 文档总览
  syntax.md                    完整指令与调用参考
  header/                      头文档
    README.md                  头文档格式与快速入门
    expressions.md             表达式语法与运算
    types.md                   类型与自定义检查
    checking.md                形式化检查
  config/                      frank.txt 配置
    README.md                  frank.txt 配置与接口识别
reference/
  rules.md                     规则全文（严格版）
  glossary.md                  术语表
```

## 文档示例约定

- **代码块类型**：`text` 代码块用于展示目录结构、数据位置简写或命名对照；`mcfunction` 代码块用于展示游戏命令；`frank` 代码块用于展示头文档中的伪代码表达式。
- **占位符与示例名**：`<module>` 表示命名空间，`<class>` 表示字段（或类）名。文档中的通用示例通常使用命名空间 `demo`、类名 `my_class`、方法名 `method` 和中间过程名 `process`。
- **分数位置简写**：文档中形如 `score player.level demo` 的简写，表示记分板 `demo` 上分数持有者 `player.level` 的分数（与原版命令顺序一致，先写分数持有者，再写记分板名）。

## 适用版本与检查工具

- 通用协作规范适用于 Minecraft Java 版 1.15 及以上版本。函数宏从 [1.20.2](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-20-2) 起可用。示例中的 `return fail`、`return run` 和 `execute if function` 需要 [1.20.3](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-20-3) 或更高版本。
- 资源目录使用 1.21 起的单数形式（如 `function/`），物品组件路径采用 1.21.5 的写法。[Classwar](quickstart/classwar/README.md) 使用 26.3。
- **条文与工具**：[规则全文](reference/rules.md)保留了所有条款的编号、要求强度和检查等级，作为人工核对与工具检查的基准。当前 Lint 工具的实现范围见 [frank.txt 配置 · 当前工具](frank/config/README.md#当前工具)。

## 历史存档

- [.archive/2026-11-11-restructure/](.archive/2026-11-11-restructure/)：按类型分页的上一版文档。
- [.archive/2026-11-3/](.archive/2026-11-3/)：早期 FCP 讨论稿与参考资料。
