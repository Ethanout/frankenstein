# frankenstein 数据包开发规范

## 总览

```text
general/         命名、字段、接口、文件组织及其他通用约定
frontend/        实体分数、NBT、实体 tag、队伍、bossbar
backend/hard/    函数、进度、谓词等资源文件
backend/soft/    假玩家分数、命令存储
misc/            按需查阅的补充细则
reference/       严格条文、术语表
frank/           头文档与 frank.txt 配置
quickstart/      快速开始与配套数据包
```

本规范用于 Minecraft Java 数据包开发，约定数据和资源的命名、位置及调用方式。

## 阅读顺序

第一次使用，先看[快速开始](quickstart/README.md)，再按资源类型查阅。每个主题先给目录或代码，再说明名称和使用方式。

逐条核对或编写检查工具时，查看[规则全文](reference/rules.md)。术语见[术语表](reference/glossary.md)。

## 两层规范

通用规范约定不同数据包如何一起使用，包括怎样划分命名空间、开放接口、标注版本和卸载数据，以及怎样共用世界中的位置和实体。这些条款的编号以 `C` 开头。

项目规范进一步约定本项目的字段、变量、storage 布局和函数路径。在 `frank.txt` 中写入 `import frankenstein`，表示项目采用这一层规范。

在项目 README 中说明采用了哪些规范、对应哪个版本或提交，以及哪些规则采用了不同做法。

## 目录

```text
quickstart/                   快速开始与配套数据包
  README.md                    示例索引
  classwar.md                  Classwar 说明
  classwar/                    Classwar 数据包
general/
  naming-basics.md             命名基础
  fields.md                    字段、属性、继承
  file-organization.md         文件组织
  collaboration.md             接口、版本、卸载
  runtime.md                   初始化、事件、玩家文本
  auto-methods.md              自动方法一览
  world-entities.md            共用工作实体
frontend/
  entity-scores.md             实体分数
  nbt.md                       实体、方块和物品 NBT
  entity-tags.md               实体 tag
  team-bossbar.md              队伍和 bossbar
backend/hard/
  functions.md                 函数
  README.md                    统一资源规则与目录索引
  resource-tags.md             资源标签
  callbacks/                   带回调的资源
    README.md                  被触发函数的命名
    advancements.md            进度
    enchantments.md            附魔
  runtime/                     运行时资源
    README.md                  按资源类型索引
    predicates.md              谓词
    item-modifiers.md          物品修饰器
    number-providers.md        数值提供器
    loot-tables.md             战利品表
    structures.md              结构模板
    recipes.md                 配方
  static/                      加载前的资源定义
    README.md                  世界生成、密度函数、实体变种等
backend/soft/
  scoreboard.md                假玩家分数
  storage.md                   命令存储
misc/
  resource-interfaces.md       其他接口形式
  function-contracts.md        返回值、宏与回调
  callback-variables.md        回调变量、有效期和嵌套调用
reference/
  rules.md                     规则全文
  glossary.md                  术语表
frank/
  README.md                    frank 文档索引
  syntax.md                    完整指令、调用与参数语法
  header/                      头文档
    README.md                  格式、标签与调用示例
    quickstart.md              frank 表达式入门
    lexical.md                 书写规则
    expressions.md             表达式
    types.md                   类型
    checking.md                形式化检查
    questions.md               待补充的表达式规则
  config/                      frank.txt 配置
    README.md                  导入、接口声明与检查等级
    wrapper-interfaces.md       封装接口识别规则
```

这里按数据存放的位置区分前台和后台。例如，隐藏 marker 的 NBT 属于前台，storage 中的常量属于后台软编码。每种数据的有效期由它的用途决定。

## 示例写法

`text` 代码块展示目录、位置简写或写法对照；`mcfunction` 代码块展示命令；`frank` 代码块展示文档表达式。

`<module>`、`<class>` 是占位符。示例通常使用 `demo`、`my_class`、`method`、`process`，Classwar 展示角色与法师子弹示例。

位置简写 `score player.level demo` 表示记分板 `demo` 中假名 `player.level` 的分数。`score` 后先写分数持有者，再写记分板名。构建工具生成的函数由工具命名。

## 版本

资源目录示例采用 1.21+ 的单数名称，物品组件路径采用 1.21.5，宏和 `return` 需要 1.20.2+。

通用协作规范的概念适用于 1.15+。frankenstein 项目面向最新正式版，各子项目声明实际支持版本。

## 规范与工具

[规则全文](reference/rules.md)保留条款编号、用语强度和检查等级，是逐条核对的依据。Lint 实现范围见[当前工具](frank/config/README.md#当前工具)。

## 旧文档

- [.archive/2026-11-11-restructure/](.archive/2026-11-11-restructure/)：按类型分页的上一版。
- [.archive/2026-11-3/](.archive/2026-11-3/)：FCP 讨论稿和参考资料。

历史版本用于核对和追溯。
