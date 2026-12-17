# 实体 tag

## 总览

```mcfunction
tag @s add demo
tag @s add demo.my_class
tag @s add demo.my_class.sub
```

以上三个 tag 分别标明模块、类和子类，按需逐个添加。只添加 `demo.my_class.sub` 时，选择器 `@e[tag=demo.my_class]` 选不到这个实体。

## 命名

本包定义的实体 tag 应当直接使用命名空间本身（如 `demo`），或者以 `命名空间.` 开头（如 `demo.my_class`）。

当根据资源位置对应生成实体 tag 时，将资源 ID 中的 `:` 和 `/` 统一替换为点号 `.`：

```text
demo:my_class/sub  →  demo.my_class.sub
```

转换后的名称同样需要遵守[不同写法不能撞名](../general/fields.md#不同写法不能撞名)的规则。

## 临时 tag

**临时 tag** 用于在单个方法执行期间临时标记实体（例如刚召唤出来、等待初始化的实体），通常命名为 `<module>.init`。

临时 tag 不能跨方法保留，必须在当前方法执行结束前，由添加它的方法或其下属的中间过程负责移除：

```mcfunction
#> demo:my_class/create
summon minecraft:marker ~ ~ ~ {Tags:["demo.init"]}
execute as @e[tag=demo.init] run function demo:my_class/create/init
tag @e[tag=demo.init] remove demo.init
```

对于由进度、附魔等触发的回调函数，临时 tag 的添加和移除同样必须在同一个资源所对应的魔法方法及其中间过程内完成（归属关系按[统一资源规则](../backend/hard/README.md#命名与调用范围)判定）。

如果项目中定义了其他名称的临时 tag，可以在 `frank.txt` 中用 `temp_tag` 指令声明，以便检查工具识别：

```text
temp_tag demo.init
```

详细语法见 [temp_tag](../frank/syntax.md#temp_tag)。

## smithed 约定

为了与其他数据包兼容，数据包生成的非原版自然生成实体建议添加 `smithed.entity` tag；如果不希望其他数据包移动或修改该实体，可同时添加 `smithed.strict` tag：

```mcfunction
summon minecraft:marker ~ ~ ~ {Tags:["smithed.entity","smithed.strict","demo.my_class"]}
```

同时，本包也不得修改其他数据包中带有 `smithed.strict` 标记的实体。

## 多实体对象

当一个对象由多个实体组成时，附属实体的 tag 应写出所属的根字段。例如，载具和座位各用一个实体表示。

```text
demo.vehicle         载具根实体
demo.vehicle.seat    载具的座位实体
```

删除这类组合对象时：
- 调用根字段的删除方法 `demo:vehicle/__del__`，负责一并清理整组实体。
- 调用子字段的删除方法 `demo:vehicle.seat/__del__`，则只删除对应的座位实体。

至于如何将同一组对象下的各个实体关联起来（如通过记分板 ID 或 UUID 绑定），由各子项目自行决定。

## 有效期与操作范围

除临时 tag 必须在当前方法内移除外，普通实体 tag 随实体保留，何时添加或移除由具体用途决定。在编写筛选、移除 tag 或销毁实体的命令时，选择器应写明准确的过滤条件，避免误操作其他实体。

跨包读写实体 tag 时遵循对方的接口说明，详见[协作](../general/collaboration.md)。关于数据包目录下的 `tags/` 资源文件，请查阅[资源标签](../backend/hard/resource-tags.md)。

---

严格条文：[C16、C17、N3、N37、S14、S25、V20、F12](../reference/rules.md)
