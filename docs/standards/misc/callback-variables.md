# 回调变量

## 回调中的数据

### 回调函数
一个方法可以把命令作为输入。输入的命令被称为回调命令。

在回调命令中运行的函数，被称为回调函数。

假如现在有一个方法，会发射一道激光穿过沿途的实体，再按顺序对每个被激光穿透的实体运行函数：

```mcfunction
function #demo:ray/through {with:{on_hit:"function demo:player/on_hit"}}
```

### 回调变量

回调变量是传给回调命令的变量。

比如，在上述过程中，`#demo:ray/through` 的射线每进入一次实体，就：
1. 把距离写入记分板 `ray.distance demo`。
2. 对被穿透的实体运行 `function demo:player/on_hit`。

这样一来，回调命令 `function demo:player/on_hit` 就可以读取 `ray.distance demo`，来得知射线在进入 `@s` 时，距离出发点有多远。

比如，可以把距离保存到该实体身上：

```mcfunction
#> demo:player/on_hit
#   @s 为被射线穿透的实体
#   把本次命中距离存在被穿透的实体上

scoreboard players operation @s demo.player.hit_distance = ray.distance demo
```

## 回调变量的有效期

`#demo:ray/through` 准备好记分板 `ray.distance demo` 后，自动运行 `function demo:player/on_hit`，相当于给普通方法提供输入。回调变量按普通方法的输入使用，默认只读；只有 `#demo:ray/through` 的接口说明允许时，回调才可以修改它。

回调命令运行结束后，回调变量默认视为销毁，不可继续读取。如果 `ray/through` 同时把它定义为自己的输出，就按输出约定使用。

例如，`ray/through` 没有把 `ray.distance` 定义为输出时，下面的写法是错误的：

```mcfunction
function #demo:ray/through {with:{on_hit:"function demo:player/on_hit"}}
# 回调已经结束，不能再读取本次回调的距离
scoreboard players operation #temp demo = ray.distance demo
```

> [!WARNING]
> 在 `on_hit` 中再次调用 `#demo:ray/through`，会让第二道激光覆盖第一道激光的 `ray.distance demo`。即使 `on_hit` 没有直接赋值，也改变了只读的回调变量。
>
> 方法需要支持这种调用时，可以用 [ins 栈](../backend/soft/storage.md#ins)分别保存每次调用的回调变量。

---

严格条文：[C6、S16、D7](../reference/rules.md)
