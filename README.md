# NeonHK · AI 港风调色

[**在线体验**](https://neonhk-filter.deed.page/)　·　[下载离线版](https://github.com/FelixJiachengGong/NeonHK/releases/latest)　·　[评测报告](docs/RESULTS.md)

同一张照片里，霓虹招牌可以更浓，肤色、天空和海水尽量保留原色。AI 在浏览器里识别区域，照片无需上传，只调光色，不增删画面内容。

*On-device AI photo grading inspired by Hong Kong neon. Your photos stay on your device.*

[![拖动分界线，对比旺角街景调色前后的效果](docs/studio.jpg)](https://neonhk-filter.deed.page/)

试试「西贡海滩」，点「本地 AI」单独查看沙地和水面，再切换「自然」和「明显」对比效果。

**技术与验证**　用 ONNX Runtime Web 运行预训练的 PP-MobileSeg 模型，再按区域调整颜色。120 张标注图上，七类分区与人工标注的平均重叠度（mIoU）从 68.1% 提升到 72.9%。

<details>
<summary>从源码运行</summary>

使用 Node.js 22 或更高版本，在项目根目录执行以下命令。

```sh
npm ci --ignore-scripts
npm run model
npm test
npm run offline
```

打开生成的 NeonHK.html。构建静态网站可运行 `npm run web`，部署 dist 目录。

</details>

[样片署名与第三方许可](THIRD_PARTY.txt)
