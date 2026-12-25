# NeonHK · 港风智能调色

[**打开在线体验**](https://neonhk-filter.deed.page/)　·　[**下载离线版**](https://github.com/FelixJiachengGong/NeonHK/releases/download/v1.2.0/NeonHK-1.2.0-offline.zip)　·　[如何运行](#从源码运行)　·　[评测报告](docs/RESULTS.md)　·　[English](#english)

把霓虹的暖红留给招牌，把墨绿留给夜色。NeonHK 在浏览器里区分建筑、行人和山海，为同一张照片的不同区域分配调色力度。无需账号或 API 密钥，你选择的照片留在自己的设备上。

[![NeonHK 在线工作台。旺角街景左边为原片，右边为自然档结果。](docs/studio.jpg)](https://neonhk-filter.deed.page/)

## 试一张照片

1. 打开在线体验，拖动旺角街景中间的分界线。换到「明显」，看暖红灯牌、墨绿暗部和街边人物。
2. 点「本地 AI」，选择人物、建筑或灯牌，单独查看模型标出的区域及其调色方式。关闭标记，换到「西贡海滩」，点选沙地、水面、山林或天空，查看各自的边界。
3. 选择自己的 JPG、PNG 或 WebP 静态照片，保存 PNG。两档都从原片计算，切换不会叠加。导出保留完整构图，大图等比缩小至约 340 万像素，长边最多 5000 像素。

## AI 如何参与调色

![模型识别区域。黄色表示灯牌、粉色表示人物、紫色表示建筑。](docs/regions.jpg)

[PP-MobileSeg](https://huggingface.co/srom5/pp-mobileseg-base-ade20k-onnx) 通过 ONNX Runtime Web 和 WebAssembly 在浏览器的 Worker 中运行。模型估计区域，颜色规则决定力度。预测含糊时减少干预，肤色、亮字、灰白面与暗纹还有额外保护。保留原有倒影和场景内容，不生成新物体。

- [区域识别](src/vision.js) 将画面映射到 512 × 512 输入，用原片颜色细化预测边界，再沿两个轴分别还原坐标。沙地、水面和山林分别显示。
- [局部调色](src/finish.js) 平滑区域权重，对原片中已有的光色调整力度。识别标记只在预览显示。
- [输出校验](src/engine.js) 比较保存前后的像素。模型不可用、短边不足 128 像素或长短边比例超过 5 倍时切换至基础模式。

首次访问会下载网页、公开样片和模型。网络较慢时可以先用基础调色。模型和运行库压缩后合计约 13.8 MB，连续换图时会短暂复用已加载的模型。选择本地照片无需上传，线上版仍可能读取静态程序资源。完全断网使用请构建单文件版。

## 验证范围

| 检查 | 结果 |
| --- | --- |
| 120 张 Stanford Background Dataset 回归照片 | 七类语义分割平均 IoU 从 68.1% 提升至 72.9% |
| 另 48 张复测照片 | 七类平均 IoU 从 72.6% 提升至 80.7% |
| 26 张开发照片与 120 张外部照片 | 两档共 292 次 PNG 回读，像素一致 |
| 独立源码包 | 37 项自动化测试 |

上述数字对比 1.1 和 1.2。手持物与人物、浪花与湿沙仍可能混淆。山体识别较弱，重度偏色与低照度仍可能影响成片。分割指标反映与人工标注的重叠程度，不能衡量审美偏好。详见[逐类指标、测试方法和限制](docs/RESULTS.md)。

## 下载与运行

在 [Releases](https://github.com/FelixJiachengGong/NeonHK/releases/latest) 下载离线版，解压后直接打开 **NeonHK.html**。静态网站部署包也在同一页。

## 从源码运行

使用 Node.js 22 或更高版本。安装依赖和下载模型需要联网。预训练模型来自 PaddleSeg 的第三方 ONNX 转换版，按[固定摘要](models/manifest.json)校验。

```sh
npm ci --ignore-scripts
npm run model
npm test
npm run web
```

用静态服务器提供生成的 dist 目录，例如在项目根目录运行以下命令，打开 [localhost](http://127.0.0.1:8080/)。

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

也可以用下面任一入口。构建与导出使用新的目标路径，以免覆盖已有文件。

| 使用方式 | 命令 |
| --- | --- |
| 带三张样片的单文件离线版 | `npm run offline` |
| 无样片离线版 | `npm run studio -- MyStudio.html` |
| 命令行调色 | `npm run grade -- photo.jpg --style vivid --output result.png` |
| 项目内的 Codex Skill | [neonhk 使用说明](.agents/skills/neonhk/SKILL.md) |

## English

[Try NeonHK in your browser](https://neonhk-filter.deed.page/). A Hong Kong–inspired photo editor that runs PP-MobileSeg locally. It gives signs and buildings a stronger grade while keeping skin, skies and water more restrained. Compare the original, inspect the segmentation overlay and export a PNG. The online editor downloads static assets. Your selected photo stays on your device.

To build the standalone editor with three demo photos, run `npm ci --ignore-scripts`, `npm run model` and `npm run offline` with Node.js 22+. Open NeonHK.html in a modern browser.

## 样片与署名

网页样片来自 Wikimedia Commons。缩放、缩略图裁切、截图中的调色和识别标记沿用相应图片许可。第三方软件、模型与图片各自适用其来源条款，详见[第三方声明](THIRD_PARTY.txt)。

- [Mong Kok Neon Signs Night](https://commons.wikimedia.org/wiki/File%3AMong_Kok_Neon_Signs_Night_%2848127904386%29.jpg) · Benh LIEU SONG · [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/)
- [Vendor at Shilin Night Market](https://commons.wikimedia.org/wiki/File%3AVendor_at_Shilin_Night_Market_-_Taipei_-_Taiwan_%2840913287833%29.jpg) · Adam Jones · [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/)
- [Tai Long Wan, Sai Kung](https://commons.wikimedia.org/wiki/File:Tai_Long_Wan%2C_Sai_Kung_%285780245501%29.jpg) · Thomas Brown · [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)
