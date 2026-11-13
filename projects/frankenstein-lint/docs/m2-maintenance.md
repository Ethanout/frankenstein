# M2解析与编辑服务维护

M2已完成实施与本地验收，仍为未公开Alpha候选。本文说明维护入口；结果与限制见 [验收记录](m2-acceptance.md)。

## 数据更新

在项目目录运行维护命令，并显式提供需要的JDK：

```text
node dist/frank.cjs data build-editor --version 1.20.5 --java "21=<JDK21>/bin/java" --data-dir .local/version-data/editor-bundles
node dist/frank.cjs data build-editor --version 26.3 --java "25=<JDK25>/bin/java" --data-dir .local/version-data/editor-bundles
```

省略`--version`会处理输入锁中的全部版本，此时同时提供两个`--java`参数。维护命令需要源码工作区中的Java桥和输入锁；普通用户编辑和检查不运行它。

流水线先生成独立的M1格式来源，再以准确版本的官方接口构造命令dispatcher，只调用parse。它记录根重定向、子节点注册顺序、参数正反例、消费范围、错误位置和函数续行行为。过程不执行命令、不创建世界、不启动普通服务器，也不接受EULA。Java21旧版本使用锁定的官方映射；具备符号的版本直接使用符号。

`build-editor`生成配方5的VersionBundle v1，并立即运行自研解析器对照。未解释差异会使命令失败，原始证据保留在返回的`editor-build-*`目录。原M1产物及其身份保持不变。动态注册表引用和Codec字段约束通过明确的差异登记留到M3，不以“语法通过”代替结构验证。

本地研究可复用已有提取，避免重新下载：

```text
node dist/tools/version-data/runCommandProbe.js 26.3 --java <JDK25>/bin/java --extraction <已有提取目录> --source <M1完整来源目录>
node scripts/build-m2-data.mjs
node scripts/build-parameter-matrix.mjs
node scripts/compare-owned-probe.mjs
```

批量研究脚本读取`FRANK_JAVA21`和`FRANK_JAVA25`，也可以逐版本传`--java`。不要提交机器路径、JAR、映射或忽略缓存。`build-m2-data.mjs`的默认目录用于本仓库已验证的M1来源；流水线通过参数使用自己的隔离目录。

## 修改解析能力

命令路径由版本图提供。遍历器不按命令名判断语法，参数注册在`src/parser/arguments.ts`和`primitives.ts`；选择器、结构值、注册表、版本语法分别由局部模块实现。未知parser或属性组合报告能力缺口。增加由现有参数组成的命令只修改图和必要效果描述，新增参数才需要局部实现。

Brigadier的歧义选择依次看输入是否耗尽、异常是否为空，然后保留官方参数注册顺序。不能按最长匹配或可执行性挑选分支。`childOrder`是显式有序数据，不能依赖JSON对象键顺序；所有子项必须恰好出现一次。字面节点按精确名称查找，配方5只对这部分顺序排序，消除官方gamerule注册时的随机顺序；参数间的竞争顺序保持原样。重定向保留为边，不展开为树。

原始采集报告哈希保存在独立的`official-evidence.json`，运行时数据只绑定规范化dispatcher和M1来源身份。改变采样数量、异常文本或无语义影响的字面注册顺序，不会改变运行时数据身份。M1以及M2早期配方的历史对象均保留。

参数模块统一提供parse、complete、基础候选、语义分类和说明。读取器同时保存语义标记、嵌套节点以及局部字段/资源缺口。严格诊断与编辑恢复使用同一语法实现；失败节点不会生成确定性捕获。新版SNBT数值的前缀、后缀和类型化数组规则集中在`snbtNumbers.ts`。字符名称通过JDK的Character公开API生成紧凑表，运行时无Java依赖。JDK数据源变化时使用`UnicodeNames.java`和`build-unicode-table.mjs`重建，复核官方转义用例。

片段、嵌套、分支和输入限制集中在`parser/budget.ts`。缓存包含后端修订、命令、效果、词法目录及数据/环境身份。修改相关语法时更新后端修订；不能借用相邻版本目录。

## 文档与宿主

物理文本先转换为逻辑片段。参数解析在片段内使用UTF-16半开偏移，服务结果再映射回原文。跨续行标记按来源分段；补全和修复只有在来源精确、连续且唯一时才提供替换。函数加载按Java的String.trim裁剪U+0020及以下字符，不能改用JavaScript的Unicode空白裁剪；编辑查询保留末尾空格供光标定位。

`LanguageService`统一提供诊断、补全、语义标记和Hover。查询不会触发全工程分析，也不会恢复旧配置。Worker更新与查询分开传输，结果绑定会话、文档版本、上下文修订和数据身份；取消标记和宿主校验阻止过期结果发布。

`frank-mcfunction`提供独立语言模式。基础TextMate语法从共享词法和命令集合生成，语义层按实际版本细化。切换语言只改当前文档，不改用户文件关联、不禁用其他扩展。无目标版本时保留基础着色，并提供版本选择命令。

## 验证与打包

```text
npm test
npm run test:versions
npm run test:host
node scripts/benchmark-editor.mjs
npm run package
npm run verify:package
```

`npm test`包含19版本离线官方证据；`test:host`在独立VS Code配置与工作区运行。CI的三边界和全版本候选流程调用`build-editor`，远程执行状态另行记录，不能以配置文件存在代替运行结果。

构建将当前索引可达的运行时对象放到`dist/version-data`，保留来源目录中的历史对象和证据。VSIX仅使用这份精简目录。构建拒绝Spyglass导入，打包检查拒绝开发源码、测试、缓存、JAR和映射，并重新校验全部19版本内容身份。

历史Spyglass适配器在`tools/spyglass`，只有显式`npm run test:legacy`才运行。它不参与生产入口，也不能作为官方行为证据。
