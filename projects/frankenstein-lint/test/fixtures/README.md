# 命令树测试快照

`commands-<version>.json` 于 2026-11-12 从 `https://api.spyglassmc.com/mcje/versions/<version>/commands` 获取，保留 API 返回的完整命令树。六份快照用于离线重现边界版本的解析行为，不作为运行时默认命令树打包。

版本为 1.20.5、1.21.4、1.21.11、26.1、26.2、26.3。命令树来源为 Minecraft 命令报告，由 Spyglass API 提供；Spyglass 实现代码的 MIT 许可见项目 `licenses/spyglass-MIT.txt`。

`commandCases.ts` 是效果适配契约的人工输入集合。它同时用于离线边界回归和 `npm run test:versions` 的 19 个官方内置版本检查。后者已离线化，不再从 Spyglass API 下载。更新效果描述时，应检查每条定义路径和具名捕获仍能产生相应事件，不手写伪命令树替代真实版本兼容性验证。旧 API 快照保留作适配器历史回归；运行时默认数据来自 `data/version-data/builtin`。
