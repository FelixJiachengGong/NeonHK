# NeonHK · On-device AI colour grading

**用浏览器在本机为街景和风景调出老香港的光色。** 在同一张海港照片里，建筑和招牌可以更浓，海面和天空保持克制。人物、高光、暗纹和文字边缘有额外保护。只调已有光色，保留原有倒影和构图。

本项目用预训练的 [DeepLab MobileNetV2](https://github.com/tensorflow/tfjs-models/blob/master/deeplab/README.md) 估计区域，用可解释的规则决定墨绿暗部、暖红灯光和金黄高光的力度。浏览器、命令行和项目技能共用调色引擎。无需大模型 API、账号、服务器或相册权限。

## 从源码运行

使用 Node.js 22 以上版本。首次安装从 npm 和模型发布方下载依赖，按锁文件与 SHA-256 校验模型。运行时不需要联网。

```sh
npm ci --ignore-scripts
npm run model
npm test
npm run studio -- NeonHK.html
```

在浏览器中打开生成的 NeonHK.html，选择或拖入静态 JPG、PNG、WebP。点「本地 AI」查看区域，拖动分界线对比原片。选择自然或明显，保存整张 PNG。换档从原片重新选择结果。比较线和识别标记不会写入成片。构建器只写新文件。

命令行也可使用相同的引擎。两档分别使用 natural 和 vivid。输入和输出请使用不同路径。

```sh
npm run grade -- photo.jpg --style vivid --output result.png
```

返回的 vision 字段表示处理路径，deeplab 代表模型已运行，local 代表光色规则。项目内的技能见 [.agents/skills/neonhk](.agents/skills/neonhk/SKILL.md)。源码包不含照片、模型权重、个人资料或历史审核页。模型来源与校验值见 [manifest](models/manifest.json)。第三方模型、软件及评测数据各自遵循其来源条款。

## 设计与验证

- src/vision.js 负责等比预处理和分区，src/finish.js 将区域判断与局部保护合并。studio/worker.js 把推理移出界面线程。
- 人的决策包括风格定位、城市与风景的力度差异、取消人工反光、原片保护和两档交互。开发采用 AI 辅助编程、样片盲选和自动回归。未自行训练分割模型。
- 146 张照片、292 次输出回读。120 张外部照片的七类分割平均 IoU 为 65.6%，山体较弱。详见[评测方法、原始指标和已知局限](docs/RESULTS.md)。
