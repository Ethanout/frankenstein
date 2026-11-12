# 回调变量

## 回调中的数据

一个方法可以把命令作为输入，这条命令称为回调命令。它运行的函数称为回调函数。

例如，一个方法发射激光，穿过沿途的实体，并对每个命中的实体运行命令：

```mcfunction
function #demo:ray/through {with:{on_hit:"function demo:player/on_hit"}}
```

回调函数可能需要知道：激光命中当前实体时，离发射点有多远？为此，`ray/through` 每次命中实体时，先把距离写入 `ray.distance demo`，再以被命中的实体为执行者运行 `on_hit`。

这个提供给回调读取的值称为回调变量。例如，`on_hit` 可以把本次命中距离保存到实体上：

```mcfunction
#> demo:player/on_hit
#   @s 为被激光命中的实体。

scoreboard players operation @s demo.player.hit_distance = ray.distance demo
```

## 回调变量的有效期

给回调提供变量，相当于给普通方法提供输入。回调变量默认只读，只有提供它的方法在接口说明中允许时，回调才可以修改。

回调命令结束后，回调变量默认失效，不可继续读取。提供它的方法同时将其定义为自己的输出时，按输出约定使用。

例如，`ray/through` 未将 `ray.distance` 定义为输出时，下面的读取是错误的：

```mcfunction
function #demo:ray/through {with:{on_hit:"function demo:player/on_hit"}}
# 回调结束后，不能再读取本次命中的距离。
scoreboard players operation #temp demo = ray.distance demo
```

> [!WARNING]
> 在 `on_hit` 中再次调用 `#demo:ray/through`，第二道激光会覆盖第一道激光的 `ray.distance demo`，改变只读的回调变量。提供回调变量的方法需要支持这种嵌套调用时，可以用 [ins 栈](../backend/soft/storage.md#ins)分别保存每次调用的数据。

---

严格条文：[C6、S16、D7、V15、V16](../reference/rules.md)
