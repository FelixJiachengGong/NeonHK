---
name: neonhk
description: 在用户要求 NeonHK、港风霓虹滤镜或指定 NeonHK 自然档与明显档时，为用户选定的本地静态照片调色并导出 PNG。仅改变已有光色，保留构图和原有倒影。
---

用本技能目录中的 `scripts/grade.cjs` 调用所在 NeonHK 项目的引擎。需要 Node.js 22 以上和代码仓库锁定的依赖。仓库首次安装时在根目录运行 npm ci 和 npm run model。后者只下载并核对固定模型。正常处理时不联网。只处理用户指定的照片，保持本机处理，不扫描相册或上传素材。

```sh
node scripts/grade.cjs "/absolute/path/photo.jpg"
node scripts/grade.cjs "/absolute/path/photo.jpg" --style vivid --output "/absolute/path/new.png"
```

默认自然档 natural。用户明确要求明显档时用 vivid。要求两档时对同一张原片分别运行，不把输出再当输入。城市与风景的浓淡、肤色和高光保护由引擎自动决定。无需路面开关或手工场景标签。

支持静态 JPG、PNG、WebP。省略输出路径时在照片旁生成新文件，重名自动编号。指定路径必须是新的 PNG 文件。若用户指定了目录，请在该目录下选择新文件名。

成功后用返回的 output 路径交付成片，报告档位和 verification 中的实际尺寸，reduced 为真时说明等比缩小。vision 为 pp-mobileseg 时使用了本地语义分割，可按 regions 解释主要分区。vision 为 local 时只使用光色规则，明确说明未运行分割。失败时按错误信息说明原因，保留原片。不要改用生成式重绘或另套滤镜。
