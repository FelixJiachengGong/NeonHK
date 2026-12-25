# NeonHK · 港风智能滤镜

**霓虹可以更浓，灯下的肤色依然自然。**

NeonHK 为街拍和旅行照自动分区调色。你选「自然」或「明显」，AI 识别灯牌、人物和山海，调色引擎再决定每个区域用多大力度。照片在浏览器里处理，无需上传。

[**在线体验**](https://neonhk-filter.deed.page/)　·　[下载离线版](https://github.com/FelixJiachengGong/NeonHK/releases/latest)　·　[技术与评测](docs/RESULTS.md)

[![NeonHK 工作台中的旺角夜景，分界线左边是原片，右边是自然档调色结果](docs/studio.jpg)](https://neonhk-filter.deed.page/)

## 为什么用 AI 分区调色？

在旺角拍夜景，想让招牌的暖红更鲜明，整张照片一起加暖却容易让路人的脸偏橙。把同一套港风色调带到白天的西贡海滩，蓝天和海水又容易偏青。

NeonHK 用暖红的霓虹、金黄的灯光和墨绿的暗部营造老香港的夜色。遇到人像和日光风景，滤镜会自动收敛，不用逐张画选区。它只调整已有的光色，不添加灯光、倒影或其他景物。

| 旺角霓虹 | 西贡海滩 |
| --- | --- |
| ![黄色标出灯牌，粉色标出行人，紫色标出建筑](docs/regions.jpg) | ![天空、山林、沙地和水面分别标出](docs/coast.jpg) |
| 突出灯牌的暖红与金黄，减轻人物区域的偏色，保护发光文字的边缘。 | 晴天自动减轻滤镜色，保留天空、海水和沙地之间的色差。 |

**亲手试试**　打开[在线样片](https://neonhk-filter.deed.page/)，拖动分界线看原片。点「查看分区」，在旺角街景里选「人物」，再换到西贡海滩看「水面」。彩色标记不会写入成片。

## 使用自己的照片

支持 JPG、PNG、WebP 静态照片。两档都从原片计算，来回切换不会叠加滤镜。保存为 PNG，保留完整构图。大图会等比缩小至约 340 万像素，最长边 5000 像素，保存前可查看实际尺寸。

如需断网使用，在[下载页](https://github.com/FelixJiachengGong/NeonHK/releases/latest)选择文件名以 `-offline.zip` 结尾的压缩包，解压后打开 `NeonHK.html`。

## AI 做了什么？

浏览器用 ONNX Runtime Web 在本机运行预训练的 [PP-MobileSeg](https://huggingface.co/srom5/pp-mobileseg-base-ade20k-onnx) 模型，判断每个区域可能是什么。[调色引擎](src/finish.js) 再结合原片的亮度、颜色和边缘决定调整幅度。模型把握越小，分区对调色的影响越小。

手持物和人物、湿沙和浅水有时会混淆。模型无法运行时仍可使用基础调色。[查看评测数据与局限](docs/RESULTS.md)

<details>
<summary>从源码运行 · Node.js 22+</summary>

在项目根目录运行以下命令。首次安装依赖和下载模型需要联网。

```sh
npm ci --ignore-scripts
npm run model
npm test
npm run offline
```

打开生成的 `NeonHK.html` 即可使用。运行 `npm run web` 可生成用于 HTTPS 静态托管的 `dist/` 目录。

命令行和[项目技能](.agents/skills/neonhk/SKILL.md)与网页共用调色引擎。可用公开样片试跑命令行。

```sh
npm run grade -- demo/mong-kok.jpg --style natural --output result.png
```

</details>

[样片署名与第三方许可](THIRD_PARTY.txt) · [反馈问题](https://github.com/FelixJiachengGong/NeonHK/issues)（请勿上传私人照片）
