# 命名基础

## 总览

```text
demo:my_class/method     资源位置。用于函数、storage ID、bossbar ID
demo.my_class.level      点号名称。用于记分板、实体 tag、队伍
my_class.level demo      假玩家分数。模块名写在记分板 demo 上
fn / fn.unbake           主包 / 附属包的命名空间
```

## 命名空间

`data/` 下的第一层文件夹名被称为命名空间。如 `data/demo/` 的命名空间是 `demo`。

本包创建的记分板、实体 tag、storage、队伍和 bossbar 都带上命名空间。如：

```text
scoreboard objectives add demo.my_class.level dummy
tag @s add demo.initialized
storage demo:data my_class.level
bossbar demo:my_class/energy
```

同一个世界中的数据包共用这些名称。在名称中写上命名空间，就能看出数据属于哪个包。自定义 NBT 也放在以本包命名空间命名的键下，如 `{demo:{my_class:{level:10}}}`。

### 假玩家分数

命名假玩家分数时，用模块名作为记分板名，再用类名和数据项名称组成假名。例如，同样保存等级，实体分数和假玩家分数分别写成：

```text
score @s demo.my_class.level     实体分数
score my_class.level demo        假玩家分数
```

具体写法见[假玩家分数](../backend/soft/scoreboard.md)。

## 小写蛇形

名称中的英文单词全部小写，单词之间用下划线连接。需要表示层级时，用点号分隔各层；资源位置中的冒号和斜杠则按 Minecraft 语法书写。如：

```text
demo.my_class.max_health
demo:my_class/add_exp
```

类名的各个组成部分和方法名只用小写字母、数字和下划线。表示继承时，用点号连接类名各部分，如 `my_class.sub`。

名称可以简写，只要读者能看出它的含义。简写容易产生歧义时，就写完整。

## 主包和附属包

主包用项目名作为命名空间。可以单独选装的功能放进附属包，附属包的命名空间写成 `项目.包名`。如：

```text
fn:ray/cast             主包 fn
fn.unbake:block/get     附属包 fn.unbake
```

附属包使用 `fn.unbake` 时，主包中的 `fn:unbake/...` 应另取名称。两者换成点号后会重名，见[字段 · 不同写法不能撞名](fields.md#不同写法不能撞名)。

## 公共名称

公共库可以提供 `int`、`res` 这样的无前缀名称，在接口文档中登记。检查工具对未登记的无前缀名称给出警告。

---

严格条文：[C1、C2、N1、N2、N5](../reference/rules.md)
