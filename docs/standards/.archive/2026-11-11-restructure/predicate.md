# 谓词（predicate）

谓词定义文件属于后台硬编码，用于描述条件。

## 通用规范

使用本包命名空间。公开谓词说明适用对象、执行条件和用途。

## 项目规范

按 N19 使用 `<module>:<class>/<条件名>`，例如 `demo:player/is_sneaking`。1.21+ 文件位置为 `data/demo/predicate/player/is_sneaking.json`。

谓词与相关函数可属于同一字段，各自按资源类型解析。函数形式的返回约定写在其头文档中。
