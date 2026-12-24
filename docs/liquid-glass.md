# 青音液态玻璃接入

- 版本：Qyin Liquid Glass v3.0.0（发布包 SHA256：31cf7c86aa04497d5302fbbe03f93205d84f5e1dc9766ed475630160a78c04c7）。
- Skill：项目内 .agents/skills/qyin-liquid-glass/，保留完整离线工作台、说明和许可证。后续修改玻璃 UI 时可调用该 Skill。来源：https://github.com/Qyin24/qyin-liquid-glass/releases/tag/v3.0.0
- 网页运行库：src/vendor/qyin-glass/（MIT，原版 core、surface、tabs、button 和 CSS）。适配独立位于 src/glass-ui.js / src/glass-ui.css，不改第三方源码。
- 采用均衡适配：导航栏使用 GlassTabs，播放、全屏及导出等使用 GlassButton，底部容器和设置面板使用 GlassSurface。移动端避免多层玻璃重复绘制。时间轴及应用原业务状态保持原生。
- 动态舞台透过 0% 磨砂的水晶层直接显示真实合成画面，与 Skill 的分层光影、轮廓和弹簧交互组合。WebGL 最终帧并不保证异步可读，因此不接入逐帧取样、自定义位移折射或截图循环。强制颜色、高对比和减少透明度偏好保留原回退交互。
- 独立 HTML 查看器内联同一套运行库和 CSS。移除适配时，回滚相应导入、挂载和样式链接；项目内 Skill 仍可独立保留。第三方许可随 Vite 构建与单文件查看器提供。
## Unified crystal buttons

The approved schema-3 music/play recipe is the shared button style: material 0, opacity .38, clarity .94, reflection subtle, frost 0. All action buttons (including dynamically populated panels and the offline viewer) inherit this style; photo thumbnails remain actual photographs with a subtle glass frame. Navigation has one moving crystal lens. Its accessibility selection commits synchronously, while the stage changes only after the crossfade. Rapid re-selection cancels the pending transition. Native button actions, focus, and photo/selection indicators remain intact.
## 全层通透水晶

按钮、Tab 选中镜片及外框、桌面播放器/工具栏、手机底部整栏、弹窗/提示和单文件查看器现在共享同一份材质参数（material=0, opacity=.38, clarity=.94, reflection=subtle, frost=0）。旧宿主的磨砂、白色底和重复高光取消；仅信息密集弹窗保留透明中性暗色文字保护，不做背景模糊。弹窗打开时隐藏下方已不可交互的底栏，避免隔着水晶看到重叠文字。进度轨道、原生滑块和开关保留操作，手柄采用透明描边。高对比、减少透明度和强制颜色模式保持原生可访问性回退。