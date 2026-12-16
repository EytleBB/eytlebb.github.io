# 圆厅浅水预览

本次修改基于 2a15dd9 和本机 codex/museum-starlight 的 3ac99aa 及其圆厅草稿。
使用 scripts/assemble-site.py 组装，在 /museum 进入。面向初始方向，在第一根立柱靠展墙一侧的空隙横移，可从左右任一侧进入浅水。沿外墙可走到下一段展墙后方。检查移动、跳跃落地、静止消波、暂停恢复和返回主走廊。固定视角可用 /museum?perf=still&x=4.65&z=-4&pitch=-0.92 。

## 材质来源

images/museum 下的纹理按 Poly Haven 的 CC0 许可使用，已调整色调与对比度并转换为 WebP。表面贴图的 RG 保存切线空间法线的 XY 分量，B 保存粗糙度。拉丝纹理由程序生成。项目运行不依赖外部材质服务。

- [Clay Plaster](https://polyhaven.com/a/clay_plaster) · Amal Kumar · lime
- [American Walnut Veneer](https://polyhaven.com/a/american_walnut_veneer) · Jenelle van Heerden · walnut
- [Granite Tile 04](https://polyhaven.com/a/granite_tile_04) · Amal Kumar · granite
- [Clean Pebbles](https://polyhaven.com/a/clean_pebbles) · Dario Barresi、Charlotte Baglioni · pebbles
- [许可说明](https://polyhaven.com/license)

每侧使用独立的局部高度场，水深上限为 0.155 米，固定每秒 60 步，沿走廊追踪 12 米范围。反射与地面共用一次平面渲染。水下折射采样卵石河床，水滴单独按重力运动。隐藏模式沿用关闭反射和侧廊的设置。
