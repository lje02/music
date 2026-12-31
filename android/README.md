# 星海FM Android 原生版（Jetpack Compose + Google Media3）

## 核心架构
- **原生界面**：Kotlin + Jetpack Compose + Material 3 玻璃拟态视觉（支持日间/夜间自动切换、电台/频道/收藏/WebDAV 曲库 4 标签页、全屏调频播放器、FM 刻度盘及节目单弹窗）。
- **播放引擎**：Google Media3 (`ExoPlayer` + `media3-exoplayer-hls` + `media3-datasource-okhttp` + `MediaSessionService`)，支持 MP3 / AAC / OGG / HLS (`.m3u8`) 直播流与 WebDAV 音频直连、多路备用源切换与断线自动重连、熄屏保活与锁屏/蓝牙切歌控制。
- **原生音效**：通过 Android 系统 `Equalizer` 与 `LoudnessEnhancer` 挂载到 ExoPlayer 会话，支持均衡调音/低音增强/人声清亮/直通与 +3/+6 dB 响度增益。
- **个人曲库**：内置 OkHttp WebDAV 客户端（`PROPFIND` XML 解析 + 运行时 Basic Auth 内存会话），直连 NAS / Alist 浏览并队列播放 FLAC / MP3 / AAC / WAV 等音频。

## 打包生成 `.apk`

### 方式一：GitHub Actions 自动云端打包（最省事）
1. 将代码推送到 GitHub 仓库。
2. 打开仓库页面的 **Actions → Build Android APK**（每次修改 `android/` 自动触发，也可点击 **Run workflow** 手动触发）。
3. 构建完成后，在底部 **Artifacts** 中下载 `xinghai-fm-release-apk` 解压即可得到可直接安装的 `app-release.apk`。

#### 自动发布到 GitHub Releases（推荐，生成公开永久下载链接）
- **方式 A（推送版本标签）**：先更新 `android/app/build.gradle.kts` 中的 `versionCode` 和 `versionName`，提交后推送对应标签（例如 `git tag v1.3.3 && git push origin v1.3.3`），Actions 会自动打包并将 `xinghai-fm-v1.3.3.apk`（含 SHA-256 校验值与更新说明）发布到 **Releases**；带 `-alpha` / `-beta` / `-rc` / `-pre` 的标签会自动标记为 Pre-release。
- **方式 B（网页手动触发）**：在 **Actions → Build Android APK → Run workflow** 中勾选 **Publish release APK to GitHub Releases**（`release_tag` 留空则自动使用 `v<versionName>`）。
- 如仓库启用了默认只读工作流权限，可在 **Settings → Actions → General → Workflow permissions** 确认允许 Actions 创建 Release（工作流内已声明 `contents: write`）。

#### 配置固定签名（支持新版直接覆盖安装、无需卸载）
在 GitHub 仓库 **Settings → Secrets and variables → Actions** 中添加以下 4 个 Secrets：
- `ANDROID_KEYSTORE_BASE64`：`.jks` 签名文件的 Base64 编码字符串
- `ANDROID_KEYSTORE_PASSWORD`：Keystore 密码
- `ANDROID_KEY_ALIAS`：Key 别名（例如 `xinghai`）
- `ANDROID_KEY_PASSWORD`：Key 密码

### 方式二：本地 Android Studio 打包
1. 使用 **Android Studio** 打开本目录下的 `android/` 文件夹，等待 Gradle 同步完成。
2. 如需固定签名，可在 `android/keystore.properties` 中填写 `storeFile`、`storePassword`、`keyAlias`、`keyPassword`（已被 `.gitignore` 忽略）。
3. 菜单选择 **Build → Build Bundle(s) / APK(s) → Build APK(s)** 即可生成安装包。
