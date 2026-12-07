# EasyRead Tablet

在 Windows 上导入和翻译文献，在 Android 平板上接着读、划线和记笔记。这个社区适配版基于 [Edwardxlai/easyread v1.5.0](https://github.com/Edwardxlai/easyread/tree/v1.5.0)，平板端版本为 **0.2.0**。本文献阅读器与局域网配对工具的源码均在本仓库中。

## 阅读功能

- **网页双排版**。在已缓存的互动原页与 EasyRead 重排正文间切换。在支持的站点中，阅读译文时仍可拖动图表、填写表单。
- **PDF 对照**。横屏可并排阅读重排正文和 PDF 原页，竖屏与窄窗口可切换视图。原页支持独立翻页、缩放和部分交互表单。
- **批注和续读**。同一局域网内配对后可下载所选文献，并在 Windows 和平板之间同步阅读位置、段落批注及论文笔记。离线修改可在重新连接后同步。
- **选文问 AI**。可选用平板本机的 Termux 和已登录的 Codex CLI，将选文及相邻段落带入问答。

已在 Redmi Pad Pro 上验证 Playbook 图表交互、PDF 日期表单校验、横竖屏对照和离线批注同步。离线互动取决于电脑已缓存的网页资源，译文取决于已保存的翻译。详见[真机实测与已知限制](docs/redmi-tablet-check.md)。

## 从源码运行

在仓库根目录操作。电脑端使用 Python 3.10 或更高版本。构建 Android 客户端需要 JDK 17、Android SDK Platform 35 和 Build Tools 35.0.0（其他已安装的构建工具路径可通过参数指定）。

### Windows 配对工具

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install . -r tablet/requirements.txt
.\.venv\Scripts\python.exe -m tablet.pair_window
```

在配对窗口点击「选择文献库」，选中 Windows 阅读器使用的文献库目录。若要传输互动网页，启动时可用 `--cache` 指定该阅读器的 `OfflineWeb` 缓存目录。勾选文章并生成二维码后，在同一局域网内使用平板扫码配对。

### Android 平板客户端

配置 `ANDROID_HOME` 和 `JAVA_HOME` 后，在 Windows PowerShell 运行：

```powershell
python android/build.py --sdk "$env:ANDROID_HOME" --jdk "$env:JAVA_HOME"
```

安装生成的 `android/build/EasyRead-Tablet.apk`，打开文献库右上角齿轮扫码，点「下载文献」。首次构建会下载并校验 ZXing，使用本机生成的测试签名。已有侧载安装要使用相同签名才能覆盖升级。

### 验证配对服务

```powershell
.\.venv\Scripts\python.exe -m unittest tablet.test_companion
```

[平板使用指南](平板使用指南.md) · [English tablet guide](docs/tablet.en.md) · [配对工具与构建说明](tablet/README.md) · [上游桌面版说明](README.upstream.md)

## 来源与许可证

上游 EasyRead 和本仓库中的适配代码采用 [MIT 许可证](LICENSE)。保留原作者版权声明。仓库所含第三方组件遵循各自附带的许可，包括 PDF.js 及其 WebAssembly 依赖。
