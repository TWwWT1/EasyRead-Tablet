# 平板联调源码

Android 客户端在 `android/app/src/main`。Windows 配对服务与测试在同级 `tablet` 目录。电脑客户端复用 1.5.0 的阅读器和离线网页缓存。部署前请看[使用指南](../平板使用指南.md)。

- 安装 EasyRead 的 Python 依赖与 `tablet/requirements.txt`。运行 `python -m tablet.pair_window` 启动配对工具。
- 用 Android SDK 35、Build Tools 35 和 JDK 17 运行 `python android/build.py --sdk <SDK目录> --jdk <JDK目录>`；脚本按固定 SHA-256 校验 ZXing 3.5.3，并使用本机测试密钥签署 APK。
- 以当前 Windows 安装和已安装的 Electron asar 命令行脚本为参数，运行 `python tablet/build_windows_test.py <安装目录> <asar.mjs>`。生成的程序名使用独立测试标记，默认数据在用户的 `EasyRead-Tablet-Test` 配置目录。
- 需要打包配对工具时，从项目根目录运行 `python -m PyInstaller --paths . --onedir --windowed --name EasyRead-Pair --distpath windows-test tablet/pair_entry.py`。将 `tablet/launch_windows.cmd` 放在两个程序文件夹旁即可。
- `python -m unittest tablet.test_companion` 测试真实 HTTPS 和并发写入。`python -m tablet.check_transfer --jdk <JDK目录> --json-jar <org.json库>` 用 APK 的同一份网络和书架源码执行离线重试及两种冲突选择。传入已保存的测试文献和缓存，`python -m tablet.check_reader --help` 中的命令可在本机 Chromium 复测原页。`node tablet/check_windows.cjs` 验证 Windows 测试包实际启动。相关测试依赖本机已安装的 Playwright。

共享接口仅接受在二维码中指定证书的 TLS 连接及已配对设备凭证。位置写入使用桌面相同的文献目录锁；内容摘要作为当前进度版本，重复传送相同位置可安全重试，版本过期时返回当前电脑位置供用户选择。
