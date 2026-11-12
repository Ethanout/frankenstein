# 数值提供器

数值提供器可以作为计算数值的接口，见[其他接口形式](../../../misc/resource-interfaces.md)。

数值提供器的引用规则与[方法的调用规则](../functions.md#方法)一致。例如：

```text
data/demo/context_int_provider/my_class/
├── count.json
└── count/
    └── limit.json
```

`count.json` 引用 `count/limit.json`，将它的结果作为上限：

```json
{
  "type": "minecraft:uniform",
  "min": 1,
  "max": "demo:my_class/count/limit"
}
```

