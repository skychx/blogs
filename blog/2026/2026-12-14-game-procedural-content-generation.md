---
slug: game-procedural-content-generation
title: 🪩 震惊瘫坐游戏背后用到的 PCG 技术
authors: skychx
description: Codex Browser-Use Harness 架构分析，本文 80% 内容为人工撰写，AI 辅助出图和 Research
tags: [图形学]
---

import { HeroImage } from '@site/src/components/heroImage';

<HeroImage src="/img/game_pcg/hero.jpg" alt="Saltline 与 Abyssal Garden 场景融合头图" w={1600} h={640} />

GPT Astra 6.3 发布后，各个媒体渠道多了一堆「**震惊瘫坐**」的 Demo 视频，这个要比一个月前 Claude Fable 5.2 发布热度高多了。

我想除了 Astra 6.3 确实在 3D 能力上有非常大的进步，还有一个原因是 `OpenAI` 的订阅难度要远低于 `A/`，一定程度上促进了「瘫坐」视频的爆发，这些人我建议先买个好椅子对自己屁股好一些，一直瘫坐在地上也不是个事儿。

本文其实差不多一个月前就拟好了草稿了，当时还是针对 Fable 5.2 的几个 One Shot Game Demo 做的分析。不过好在 Astra 6.3 时代的这些 Game Demo 只是 精度/细节 上有了进步，背后的一些技术手段还是没什么大的变化的，所以我这里对上个月案例的分析还是有些许价值的。

{/* truncate */}

<br />

## 两个案例

我先把我分析的两个案例摆出来，这两个案例都是在浏览器上运行的，打开 URL 或者下载一个 Single HTML 浏览器打开就能玩：

| [Saltline](https://claude.ai/artifact/BGY1SztrAYcJQHSsnHHGmp) | [Abyssal Garden](https://noniv.github.io/abyssal-garden/) |
| -------- | -------------- |
| ![Saltline](/img/game_pcg/saltline_hero.jpg) | ![Abyssal Garden](/img/game_pcg/abyssal_garden_hero.jpg) |
| Anthropic 员工创建的一个 3D 枪战游戏 | 纯代码生成的一个 3D 水下乐园 |

<br />

Saltline 这个案例应该大部分见过了，当时在微信群里传了个遍，Abyssal Garden 单纯就是我觉得比较漂亮。为了分析这两个案例，我让 Codex 搓了一个[游戏拆解工作台](https://game-tech-analyzer.supercodepower.com/)，可以对这两个 demo 里的 模型/纹理/灯光/音频 做拆分，感兴趣的读者可以跳转查看。

![游戏拆解工作台](/img/game_pcg/game_tech_analyzer.jpg)

<br />

## PCG 分析

先简单的说一下 **PCG（Procedural Content Generation，程序化内容生成）**，它主要是通过用算法和数学规则代替纯手工制作，通过参数控制自动算出地形、纹理、资产等游戏内容，其实也比较成熟了，在游戏领域运用还是挺广的。这次的两个 Demo 就是靠 PCG 技术在 runtime 层生成了大量的游戏素材才能在较小的体积下创造出较为丰富的视觉和交互体验。

<br />

### 体积怎么这么小

初次体验 Saltline 的人，第一感觉是这个质感的游戏为什么这么小！只有 1.4 MB，但从光影建模渲染上看完成度都是很高的。

我一开始以为是不少素材资源是通过 CDN 等方式引入的，但研究了一下发现我还是想简单了，相关的素材资源其实都是实时生成的，唯一依赖的 ThreeJS 框架还是直接内联到 HTML 中的（大概 500 KB）。而另一个 Abyssal Garden 案例，大小只有 97 KB，内部的各种模型/贴图/地形，都是靠程序化生成的。

| Saltline | Abyssal Garden |
| -------- | -------------- |
| ![Saltline 体积拆分](/img/game_pcg/saltline_size.png) | ![Abyssal Garden 体积拆分](/img/game_pcg/abyssal_garden_size.png) |
| 游戏相关代码其实只有 600 KB | 无第三方依赖，总体积只有 97 KB |

PCG 把文件体积控制到这么小，其实从源头上理解也非常简单。

比如说对于一个 3D 球模型，在数学上记录其实也就一行 $x^2 + y^2 + z^2 = 1$，代码做记录也就是一行左右。但是如果把这个单位球转为 obj 文件，随着精度的增加，文件体积可以从 xB 增加到 xKB。

但是对于渲染用的 GPU 来说，直接拿数学公式渲染肯定是不现实的，所以必须在渲染前在内存里把相关的公式代码 “解压缩” 为 GPU 可以理解的格式。这也是这批打着小体积**噱头**的 Game Demo 启动前都有个预热的过程，而且游玩的时候发热可能也比较严重，都是把之前的编译层工作放到 runtime 层做了。

就拿 Saltline 为例，它的 24 套贴图生成代码从文件体积上看，可能就 十几KB，但是生成后的贴图还得在显存中占了 111.6 MB，AI 再牛逼还是受限于客观物理限制的。

-----------

大体上理解了体积这么小的原因，我们就看看它们用了些什么 PCG 技术。

<br />

### 噪声

**噪声**我认为是 PCG 技术中最有意思的一个工具了。只需要一个伪随机数生成器，再加入一些扰动和叠加，不同的采样方式就能获取到无尽的素材。

噪声其实和声音没啥关系，它本质上就是一个「平滑且确定的伪随机函数」。你可以把它理解成一个纯函数，输入空间坐标 `(x, y)`，它就会稳定返回一个数值；而且相邻坐标算出来的值是连续渐变的。

这种**宏观上随机，微观上连续**的特性，其实和自然界的一些现象特别像，我们只要把输出值映射成一些物理属性，比如说 高度/密度/颜色 啥的，就可以用纯函数的方式搞出来不同的纹理。

![噪声可视化：从白噪声到地形高度](/img/game_pcg/noise_steps.jpg)

<br />

然后因为是纯函数，可以非常方便的把多个噪声函数叠加起来丰富细节，这个专业术语叫 **fBm（分形布朗运动，Fractal Brownian Motion）**。可视化一下就是下面的这个效果：


![fBm 多层噪声叠加效果](/img/game_pcg/noise_fbm.jpg)

<br />

说完大致的理论，我们再结合游戏看看案例。下面是「Abyssal Garden」的一个小案例，我让 AI 把每一步的数学操作都列了出来，可以很清晰的看出如何通过数学变换把噪声转为岩石上的裂纹的：

![Abyssal 岩石细节图：脊线和裂纹生成步骤](/img/game_pcg/noise_ridge_crack.jpg)

<br />

### Voronoi

说完噪声，我们再说一下 **Voronoi**。Voronoi 这个词不常见，因为这是个俄罗斯人名，显而易见是作为发明人冠名的。

Voronoi 图其实也很有意思，从计算机理论上看，它本质上就是 2D 空间里的**最近领分类**：

![Voronoi 图原理示意](/img/game_pcg/voronoi_cells_intro.png)

- 先在 2D 空间里随机撒 n 个点
- 对于 2D 空间里的每个像素，都计算一下它到这 n 个点的距离，距离哪个点近就归哪个点管理，然后按管理权限把颜色涂上
- 有些像素点肯定会处在距离两个点一样近的地方，这个就是分界线


<br />

对 Voronoi 有些理论上的认知了，我们可以看看它在游戏里怎么搞。比如说下面的这个混凝土裂纹，就是在原始的 Voronoi 基础上对分界线做了扭曲，再加入一些遮罩后就非常接近现实中的混凝土表面裂痕了：

![混凝土的裂缝：扭弯了的 Voronoi 分界线](/img/game_pcg/voronoi_concrete_cracks.jpg)

<br />

其实 噪声 和 Voronoi 一般都是配合着使用的，比如说 Saltline 里集装箱上的铁皮生锈效果就是两者结合的，最后再配上颜色就非常像了：

| 锈迹如何生成的 | 给锈迹上上色 |
| -------- | -------------- |
| ![锈迹如何生成的](/img/game_pcg/saltline_texture_rust_damage.png) | ![给锈迹上上色](/img/game_pcg/saltline_texture_rust_layers.jpg) |

<br />

Saltline 中其他的贴图，基本上都是按照类似的思路程序化生成的，几百行代码就能生成下面的这些贴图效果，不得不感叹数学的神奇：

| 生成的贴图 | 贴图运用场景 |
| -------- | -------------- |
| ![Saltline 程序化贴图一览](/img/game_pcg/saltline_texture_gallery.jpg) | ![Saltline 贴图游戏内运用场景](/img/game_pcg/saltline_texture_in_game.jpg) |

<br />

### 分形

**分形**可能是本文最容易理解的一级了，我相信大家在学习「递归」这个概念的时候或多或少都接触过，因为**分形就是在几何空间上的递归**。在现实世界里，很多场景其实都可以抽象为分形结构，比如说树杈，花椰菜等持续分叉的场景。

![二维递归树：分形深度演示](/img/game_pcg/fractal_tree2d_depth.png)

<br />

在 Abyssal Garden 案例中，分形主要是用来生成珊瑚树的：

![Abyssal Garden 珊瑚树分形递归深度](/img/game_pcg/fractal_coral_depth.jpg)

<br />

分形其实除了上面比较直观的案例，其实也可以和上面的噪声一起协作，生成海岸线/高低起伏的表面啥的，不过这两个案例里没有现成的内容就不展开说了。

<br />

### SDF

**SDF（Signed Distance Field，符号距离场）** 这个技术其实在两个案例里就出现了一处。但是我觉得这个东西很有意思，出于私心还是放在这里了。

平时我们建 3D 模型，大多是先摆出一堆顶点，然后把这些顶点连成三角形，最后形成一个完整的白模。但是 SDF 思路更数学一些：它不记录任何顶点，而是给出一个**数学函数**。只要把空间里任意一个点的坐标传进去，函数就会告诉你这个点离物体表面有多远。如果点在形状外面，返回正数；在形状里面，返回负数；正好落在表面上，结果就是 0。

就拿一个最简单的圆来举例，画一个半径为 0.8 的圆，那根据定义，输入一个 `(x, y)` 坐标点，输出一个数字。如果输入圆心坐标，那肯定会输出 -0.8，负号表示这个点在圆内，0.8 表示距离圆表面的距离。

![距离场的三个用处：符号、大小、方向](/img/game_pcg/sdf_circle_grid.jpg)

同样道理，可以在数学层面上构建出一堆基础图形：

![二维基本形状图鉴](/img/game_pcg/sdf_primitives_2d.jpg)

<br />

SDF 从 2D 迁移到 3D 后，也就是多个维度，可以生成一些看上去还可以的 3D 模型：

![从二维到三维：挤出和旋转](/img/game_pcg/sdf_extrude_revolve.jpg)

<br />

我们学会了 1+1 后，就可以尝试做点儿有挑战的难题了。下面是一个利用 SDF + Raymarching 技术，从几个基础几何体开始一步步雕刻出一个小女孩和一套雪景的案例。

具体代码可以到 [shadertoy](https://www.shadertoy.com/view/WsSBzh) 欣赏。

<iframe
  width="560"
  height="315"
  src="https://www.youtube.com/embed/8--5LwHRhjk?si=V-ZxtmXo9qJSpaAH&amp;start=7"
  title="YouTube video player"
  frameborder="0"
  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" 
  referrerpolicy="strict-origin-when-cross-origin"
  style={{
    margin: "0 auto",
    display: "block",
    width: "100%",
    maxWidth: "640px",
    height: "auto",
    aspectRatio: "16 / 9",
  }}
  allowfullscreen>
</iframe>

<br />

### 程序化建模

建模这块儿其实我感觉可以展开说一说。Astra 6.3 最让人惊叹的能力之一，就是它可以在 Blender 上完成很多高精度的建模。这种操纵外界软件建模的手段其实和本案例中的建模难度还是不太一样的。

操纵 Blender 时，其实更像在雕刻，最后形成的白模体积相对还是比较大的。把这些模型文件如果塞入游戏 HTML 文件，最后的体积很难控制在一个较小的范围里。所以这两个游戏还是延续上面的思路，模型都是靠一些基础的，数学表达容易的基础模型拼在一起的。

<br />

比如说 Saltline 里的那两个追着你跑的机器狗和无人机，其实放大细节拆解的话，基本都是各种 长方体/圆柱体/球 拼在一起的，这些元素代码表达比较简单，非常适合在内存里直接生成模型：

![机器狗程序化建模线框拆解](/img/game_pcg/modeling_dog_wireframe.jpg)

感兴趣的话，我建议大家直接用我 vibe 的[游戏拆解工作台](https://game-tech-analyzer.supercodepower.com/)，可以清楚的看到各个模型的细节：

![游戏拆解工作台查看无人机线框细节](/img/game_pcg/modeling_drone_analyzer.jpg)

<br />

除了这种简单的几何体拼接，还可以利用噪声技术，把一个标准的 3D 球做挤压，形成一个石头模型：

![一块石头的四步程序化生成](/img/game_pcg/modeling_rock_steps.jpg)

<br />

当然你可以更近一步，比如说 Abyssal Garden 中，有 134 万海藻叶，如果这些海藻叶都有建模，浏览器是吃不消的。所以在这种极限场景里，根本没有 3D 模型，全是顶点着色器实时根据各种状态（坐标、长度、朝向 等）**实时**算的：

| 叶片的生成 | 海藻的生成 |
| -------- | -------------- |
| ![海藻叶片顶点着色器生成](/img/game_pcg/modeling_kelp_leaf.jpg) | ![22 米高海藻生成过程](/img/game_pcg/modeling_kelp_plant.jpg) |

<br />

上面的各种技术来回组合，就形成了这两个令人惊叹的游戏世界：

| Saltline | Abyssal Garden |
| -------- | -------------- |
| ![Saltline 港区关卡全景](/img/game_pcg/modeling_saltline_world.jpg) | ![Abyssal Garden 水下海藻林场景](/img/game_pcg/modeling_abyssal_world.jpg) |

<br />

### 声音合成

游戏里面音效也是非常重要的环节。两个案例里都没有搞外置的音频文件，都是靠合成函数实时合成的。因为所有的声音都是合成音效，波形上一般都会比较平滑，听感和真实世界的声音比会廉价很多。所以游戏中的音效都是多个合成音效叠加的。

拿 Saltline 里的枪声为例，它的声音其实是 5 段音效合成的：

![Saltline 枪声频谱与 5 层合成波形拆解](/img/game_pcg/audio_saltline_gunshot.jpg)

最上面是成品的频谱图（横轴是时间，纵轴是音高，颜色越亮表示响度越大），底下是每层的说明：

| 层 | 做法 | 听感 |
|---|---|---|
| 啪 | 12~20 毫秒的噪声，只留 2600 Hz 以上的高频，迅速衰减 | 起音的爆裂 |
| 砰 | 一个正弦波，110 毫秒内从 160 Hz 滑到 45 Hz | 胸口感到的低频冲击 |
| 枪身 | 300~2500 Hz 的噪声，再加 760 Hz 附近一小段共鸣 | 声音的“主体” |
| 空气 | 4800 Hz 以上的嘶声，拖 160 毫秒 | 空间感 |
| 枪机 | 35 毫秒后和 62 毫秒后，两组固定频率的金属共振 | “咔嚓”的机械声 |

<br />

其他的声音也类似于这种，拆分为不同的部分然后互相叠加，模拟出来最终的声音。

<br />

## 一点儿感慨

上边的内容都比较干，估计看到最后的人也不多，就说点儿我最近的一些感想吧。

这种拆解能力的文章长久看（长久指最多一年），其实意义肯定是越来越小的，而且从上面的配图大家也能看出，我也是借助了 AI 的能力去做拆分的。

对于一个真实的游戏来说，我的这些分析其实都是细枝末节，很多能力其实都被游戏引擎封装了，没被封装的能力也被 AI 吞噬了大半部分，再过个一年半载，只要模型公司认为这块儿有意义（无论是股价意义还是能力意义），长板肯定是越来越长的。

只要接触过这批 SOTA 模型的人都不可否认，人在整个系统中的重要性确实越来越低了。面对这种如克苏鲁一般的巨物，自媒体做个大 Demo 发到社交媒体上吸引流量，然后靠流量变现，在商业上是闭环的；但不是做自媒体的人也跟着搞个「震惊瘫坐」的视频，播放量没多少的同时，沉浸在自我感动的澎湃体感和对他人没赶上趟的鄙夷中，这种月经游戏实在没什么意思。

所以在这种大前提下，我做这些拆解更多是满足自己的**好奇心**。即使 AI 现在是个万能许愿机，我熟悉的不熟悉的领域都能搓个不错的东西出来，但剥离掉那些情绪化的叙事，去了解它们到底调用了什么、解决了什么问题、最后实现了什么需求，这种非情绪化的内容，对我个人来说可能才是更有意义的。

<br />

## 参考/鸣谢

- [Saltline](https://claude.ai/artifact/BGY1SztrAYcJQHSsnHHGmp)
- [Abyssal Garden](https://noniv.github.io/abyssal-garden/)
- Gemini Neon
- Claude Fable
- GPT Astra
