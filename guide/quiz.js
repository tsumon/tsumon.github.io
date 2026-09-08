/* 教材讲解：章末自测。先讲解、后自测。不锁关。 */
(function () {
  "use strict";

  var KEY = "guide-quiz-v1";
  var LETTERS = "ABCD";

  var BANK = {
    ch01: [
      {
        q: "大语言模型每一步真正在干什么？",
        choices: ["一次写出整段文章", "预测下一个 token", "先翻译再摘要", "给每个词打情感分"],
        a: 1,
        why: "NTP：已经看见的当输入，只在词表里分类下一个位置。书 §1.1 · p.17"
      },
      {
        q: "「自回归」指的是哪件事？",
        choices: ["训练时必须有老师逐句批改", "吐出的字接到输入后面，再猜下一个", "先生成英文再译成中文", "同时预测整句里所有位置"],
        a: 1,
        why: "自己的输出变成下一步的输入。图 1.1 的循环就是这件事。书 §1.1 · p.17"
      },
      {
        q: "自监督切训练数据，答案从哪来？",
        choices: ["人工逐字批改", "程序把文本自己切开，后一个当目标", "从百科问答库抄标准答案", "用强化学习的奖励代替"],
        a: 1,
        why: "表 1.1、图 1.2：窗口错开一位，答案就是切开的文本。书 §1.3 · p.18"
      },
      {
        q: "交叉熵损失本质在盯什么？",
        choices: ["所有错误类别概率的平均", "生成速度", "正确答案那一格的 −log(p)", "句子长度"],
        a: 2,
        why: "独热是试卷，模型分布是答题卡，损失只看正确类的 −log(p)。本质是分类。书 §1.5 · p.19–20"
      }
    ],
    ch02: [
      {
        q: "tiktoken 切出来的 token 是什么？",
        choices: ["一定是一个汉字", "一定是一个英文单词", "词表里的编号，可长可短", "一个拼音字母"],
        a: 2,
        why: "BPE 把常一起出现的片段合并。token 不是字，也不是单词。书 §2.1.1 · p.21"
      },
      {
        q: "因果掩码是为了禁止什么？",
        choices: ["看太长的提示词", "偷看尚未写出的未来位置", "使用多头注意力", "加载预训练权重"],
        a: 1,
        why: "生成时后面的字还不存在；训练也要对齐这一点，不许往后看。书 §2.2 · p.21–43"
      },
      {
        q: "注意力里 Q、K、V 的直觉分工是？",
        choices: ["Q 提问、K 名牌、V 口袋", "Q 损失、K 学习率、V 批次", "三者是同一份独热向量", "只有 V 参与计算"],
        a: 0,
        why: "用问题去对名牌，再按匹配程度掏口袋里的内容。书 §2.2"
      },
      {
        q: "训练一步的四行顺序是？",
        choices: ["更新 → 前向 → 损失 → backward", "zero_grad → 前向算交叉熵 → backward → 更新", "先加载权重再切数据", "只做 backward，不走前向"],
        a: 1,
        why: "zero_grad → 前向算交叉熵 → backward → AdamW.step。书 §2.3"
      }
    ],
    ch03: [
      {
        q: "强化学习里交互的两边是谁？",
        choices: ["编码器和解码器", "智能体和环境", "教师和学生", "奖励模型和价值网络"],
        a: 1,
        why: "智能体看状态、出动作；环境给奖励、换下一状态。图 3.1。书 §3.1 · p.47"
      },
      {
        q: "策略 π(a|s) 输出的是什么？",
        choices: ["下一步的确定动作编号", "看见状态后各动作的概率", "环境转移矩阵", "折扣因子 γ"],
        a: 1,
        why: "按概率采样才会探索。网络来当 π，就是深度强化学习。书 §3.1–3.2"
      },
      {
        q: "回报 G 和眼前那 1 分的关系？",
        choices: ["G 就是眼前的即时奖励", "G 是打折之后的未来奖励总和", "G 是损失函数", "G 只在倒立摆里等于 200"],
        a: 1,
        why: "γ = 0 只看眼前，γ = 1 把以后全算上。书 §3.2 · p.47–60"
      },
      {
        q: "贝尔曼方程在说什么？",
        choices: ["现在的价值 = 这一拍奖励 + γ × 以后的价值", "策略必须是确定性的", "环境每步必须给 +1", "价值网络比策略更重要"],
        a: 0,
        why: "把「以后」递推成「下一拍的价值」。书 §3.5 · p.47–60"
      }
    ],
    ch04: [
      {
        q: "策略梯度法里，你能直接改的是哪一块？",
        choices: ["环境的转移规律", "奖励函数", "策略 π", "状态空间大小"],
        a: 2,
        why: "环境和奖励都不归你。只能拧策略。书 §4.1 · p.61"
      },
      {
        q: "REINFORCE 评估某一步，该用哪段回报？",
        choices: ["整条轨迹从头加到尾的 G(τ)", "这一步之后的回报 Gt", "只有眼前即时奖励", "下一章 PPO 的 clip 比值"],
        a: 1,
        why: "过去的分已经发生，别算进这一步的权重。书 §4.3"
      },
      {
        q: "减去基线主要是为了什么？",
        choices: ["让奖励永远为正", "减小方差；注定要倒时权重接近 0", "把策略改成价值函数", "提高 γ"],
        a: 1,
        why: "Gt − V(s)。杆已经注定要倒，别瞎强化。书 §4.4–4.5"
      },
      {
        q: "GAE 里的 λ 在做什么？",
        choices: ["替换学习率", "在「只看下一步」和「看完全程」之间滑动", "决定动作空间大小", "把策略变成确定性"],
        a: 1,
        why: "λ 从一步 TD 滑到蒙特卡洛。书 §4.8 · p.61–90"
      }
    ],
    ch05: [
      {
        q: "PPO 要解决的核心麻烦是什么？",
        choices: ["词表太大", "步子太大，策略崩溃", "没有奖励函数", "交叉熵算不动"],
        a: 1,
        why: "差策略采出差轨迹，训练越带越差。书 §5.1 · p.91"
      },
      {
        q: "比值 r = πθ(a|s) / πold(a|s)。r = 1 表示？",
        choices: ["策略崩溃了", "新旧策略在这个动作上没改", "优势一定为正", "必须立刻 clip"],
        a: 1,
        why: "新概率除以旧概率。没改就是 1。书 §5.2 · p.91–98"
      },
      {
        q: "论文里 clip 的 ε 常用多少？r 被卡在哪？",
        choices: ["ε = 1，卡在 [0, 2]", "ε = 0.2，卡在 [0.8, 1.2]", "ε = 0，不许任何更新", "ε = 0.5，卡在 [0.5, 1.5]"],
        a: 1,
        why: "clip 把 r 卡在 [1−ε, 1+ε]。书 §5.2 · p.91–98"
      },
      {
        q: "第一次反向传播、新旧策略还相同的时候，PPO 会怎样？",
        choices: ["立刻锁死不能训练", "退化成普通策略梯度", "必须先训奖励模型", "比值永远是 0"],
        a: 1,
        why: "此时 r = 1，clip 还没起作用。书 §5.2"
      }
    ],
    ch06: [
      {
        q: "PPO 实战里一张骨干上的两个头分别出什么？",
        choices: ["损失和学习率", "Actor 出动作概率，Critic 出价值标量", "Q 和 K", "chosen 和 rejected"],
        a: 1,
        why: "策略演戏，价值打分。书 §6.1 · p.99"
      },
      {
        q: "一圈更新的顺序是？",
        choices: ["先 clip 再去环境里玩", "采集 (s,a,r) → GAE 算优势 → 多轮 clip 更新", "只更新 Critic，不动 Actor", "先加载 CLIP 权重"],
        a: 1,
        why: "先玩再算。同一批数据上做 K 轮 clip。书 §6.1–6.4 · p.99–103"
      },
      {
        q: "同一批轨迹能复用几轮，前提是什么？",
        choices: ["把学习率设成 1", "更新被按在近端，新策略没走太远", "必须关掉 GAE", "环境是倒立摆才能复用"],
        a: 1,
        why: "这就是比纯 on-policy 更省样本的地方。书 §6.4"
      },
      {
        q: "GAE 在这套循环里何时计算？",
        choices: ["采样之前", "采完一批之后、clip 更新之前，从后往前扫", "每个 token 单独训完再算", "只在推理时算"],
        a: 1,
        why: "用 GAE 从后往前扫，得到每一步的优势。书 §6.2–6.3"
      }
    ],
    ch07: [
      {
        q: "KL(p∥q) 在问什么？",
        choices: ["p 和 q 的欧氏距离", "用 q 来描述真正的 p，平均要多付多少「惊讶」", "哪个分布均值更大", "学习率该设多少"],
        a: 1,
        why: "它不是对称距离：KL(p∥q) 一般不等于 KL(q∥p)。书 §7.1 · p.105"
      },
      {
        q: "重要性采样的权重是哪一项？",
        choices: ["π − b", "π / b", "γt", "−log(p)"],
        a: 1,
        why: "从 b 抽样，每个样本乘 π/b，期望就对上 π。书 §7.2"
      },
      {
        q: "b 离 π 太远时会发生什么？",
        choices: ["损失自动变 0", "权重爆炸，方差炸", "KL 变成对称距离", "clip 失去意义所以更好"],
        a: 1,
        why: "所以策略不能走太远。这就是近端的理由。书 §7.2 · p.105–118"
      },
      {
        q: "PPO 的 clip 在数学上接近在做什么？",
        choices: ["精确最大化全局目标", "在近处优化一个局部下界", "把 KL 变成交叉熵", "训练一个奖励模型"],
        a: 1,
        why: "替代目标：在近处优化下界。clip 是工程上的近端。书 §7.3"
      }
    ],
    ch08: [
      {
        q: "GRPO 用什么代替价值网络当基线？",
        choices: ["人类逐 token 打分", "同一起点一组轨迹的均值和标准差", "交叉熵本身", "固定常数 1"],
        a: 1,
        why: "Group Relative：一组轨迹互相当尺子。不必训练 V。书 §8.1 · p.119–121"
      },
      {
        q: "一条轨迹里每个动作先分到什么优势？",
        choices: ["各算各的逐步 TD", "所在轨迹的同一条组内优势", "只有最后一个动作有优势", "随机 +1 或 −1"],
        a: 1,
        why: "Ai = (ri − μ) / σ，再赋给这条上的每个动作。图 8.1 · p.121"
      },
      {
        q: "GRPO 更新时还保留 PPO 的哪件衣服？",
        choices: ["必须训练 Critic", "clip，外加可选的 KL(π∥πref)", "DPO 的 chosen/rejected 对", "U-Net 去噪"],
        a: 1,
        why: "近端没有丢。目标函数看起来像 PPO。书 §8.1–8.2 · p.119–125"
      },
      {
        q: "GRPO 相对 PPO 最直接省掉的是？",
        choices: ["策略网络", "价值网络 Critic", "clip", "采样"],
        a: 1,
        why: "组内相对就是基线。省参数、省显存。书 §8.1"
      }
    ],
    ch09: [
      {
        q: "预训练阶段仍在做什么？",
        choices: ["按指令回答", "NTP：看见前面，猜后面", "直接用人类偏好更新", "训练奖励模型"],
        a: 1,
        why: "还是第一章的下一 token。式 (9.1)。书 §9.1 · p.127"
      },
      {
        q: "SFT 相对预训练，数据变成什么样？",
        choices: ["仍然是任意网页续写", "指令–回答；常常只对答案算损失", "必须成对的 chosen/rejected", "一组 8 条回答比相对"],
        a: 1,
        why: "换成「按指令回答」。书 §9.1–9.2 · p.127–131"
      },
      {
        q: "RLHF 想把什么变成更新信号？",
        choices: ["图像补丁", "人类偏好", "词表大小", "γ 折扣"],
        a: 1,
        why: "对齐人：让模型更听话、更像人要的。书 §9.2"
      },
      {
        q: "书上对照的三条对齐路是？",
        choices: ["SGD / Adam / AdamW", "PPO / DPO / GRPO", "ViT / CLIP / 扩散", "SFT / 预训练 / 推理"],
        a: 1,
        why: "PPO 要奖励模型；DPO 直接吃偏好对；GRPO 一组回答里比相对。书 §9.2 · 图 9.1–9.4"
      }
    ],
    ch10: [
      {
        q: "DPO 一条样本的三件套是？",
        choices: ["状态、动作、奖励", "prompt、chosen、rejected", "Q、K、V", "Actor、Critic、GAE"],
        a: 1,
        why: "同一提示下，人类更喜欢哪一句、不喜欢哪一句。书 §10.1.1 · p.133"
      },
      {
        q: "怎样的偏好数据容易废？",
        choices: ["正负例差很多", "正负例太像，或出现 A≻B≻A 的循环", "来自开源偏好集", "prompt 比较短"],
        a: 1,
        why: "人自己都分不清，或标出循环，模型什么都学不到。书 §10.1.1 · p.133–134"
      },
      {
        q: "DPO 损失在拉什么、用 β 拉住谁？",
        choices: ["拉高 rejected，β 拉住环境", "拉高 chosen 相对 rejected 的对数几率，β 拉住参考模型", "只拉学习率", "拉高即时奖励 Rt"],
        a: 1,
        why: "口诀：你的大语言模型实际上是一个奖励模型。书 §10.1.2 · p.133–157"
      },
      {
        q: "SFT 阶段交叉熵应该落在哪？",
        choices: ["整段 prompt + 答案", "只落在答案 token 上", "只落在标点", "每个 token 平均分给 RM"],
        a: 1,
        why: "提示词不是要它「学会复读问题」。书 §10.2"
      }
    ],
    ch11: [
      {
        q: "InstructGPT / PPO 对齐的三步是？",
        choices: ["预训练 → 扩散 → CLIP", "SFT → 奖励模型 → PPO", "采集 → GAE → clip 三步都在 SFT 里", "DPO → GRPO → DAPO"],
        a: 1,
        why: "先听指令，再学打分，再用 PPO 拧。书 §11.1 · p.159"
      },
      {
        q: "奖励模型 RM 通常怎么打分？",
        choices: ["每个字 +1，像倒立摆", "看完整回答打一个分", "只给标点打分", "必须逐步给 KL"],
        a: 1,
        why: "不是倒立摆那种逐步 +1。书 §11.2"
      },
      {
        q: "中间 token 的即时奖励 Rt 主要是什么？",
        choices: ["RM 的整段分", "对参考模型的 KL 惩罚", "格式分 0.1", "交叉熵本身"],
        a: 1,
        why: "eos 之前主要是 KL；最后一个 token 再加上 RM 的分。书 §11.3 · p.159–179"
      },
      {
        q: "β 在这里控制什么？",
        choices: ["图像分辨率", "别离 SFT / 参考模型太远", "词表大小", "组的条数 G"],
        a: 1,
        why: "逐步 KL 把新策略按在参考附近。书 §11.3"
      }
    ],
    ch12: [
      {
        q: "用 GRPO 微调 LLM 时，一组里比的是什么？",
        choices: ["不同提示词", "同一提示采出的 G 条回答", "chosen 和一张图", "新旧词表"],
        a: 1,
        why: "同一道题生成一组回答，比谁的奖励高。书 §12.1 · p.181"
      },
      {
        q: "书上的规则奖励怎么加？",
        choices: ["只有格式 1.0", "格式 0.1 + 答案 1.0，满分 1.1", "每步 +1 直到 200", "RM 输出任意实数"],
        a: 1,
        why: "格式对了给一点，答案对了给一大块。书 §12.1–12.3"
      },
      {
        q: "这条回答上的每个 token 先分到什么？",
        choices: ["各不相同的逐步 RM 分", "同一个组内优势 A = (r−μ)/σ", "只有 eos 有优势", "DPO 的 β"],
        a: 1,
        why: "和第八章同一套组内相对。书 §12.1"
      },
      {
        q: "DAPO 相对 GRPO 的两个改动是？",
        choices: ["加上 Critic；加大 KL", "token 级损失；去掉 KL，省掉参考模型显存", "改用 U-Net", "必须人工逐步打分"],
        a: 1,
        why: "token 级、去 KL。书 §12.2–12.3 · p.181–217"
      }
    ],
    ch13: [
      {
        q: "Vision Transformer 先把图怎么样？",
        choices: ["整张图压成一个标量", "切成 patch，每块投影成向量", "先加高斯噪声", "改成文本 token"],
        a: 1,
        why: "图变成 token 序列。书 §13 · 图 13.1 · p.219"
      },
      {
        q: "CLS token 是干什么的？",
        choices: ["记录位置", "前面再塞一个专门用来做分类的座位", "因果掩码的开关", "代替位置编码"],
        a: 1,
        why: "分类看它，而不是随便挑一个补丁。书 §13 · p.219–232"
      },
      {
        q: "为什么还要加位置编码？",
        choices: ["否则打乱图还是同一袋块，分不清这块从哪来", "为了降低词表", "为了做因果掩码", "为了预测噪声"],
        a: 1,
        why: "注意力本身不管顺序。书 §13"
      },
      {
        q: "ViT 编码器里的注意力有没有因果掩码？",
        choices: ["有，和 GPT 一样不许看右边", "没有：分类要看全图", "只在 CLS 上有", "由 γ 决定"],
        a: 1,
        why: "分类不是从左到右写字。书 §13"
      }
    ],
    ch14: [
      {
        q: "CLIP 的结构直觉是？",
        choices: ["一个 U-Net 去噪", "两个编码器，一个嵌入空间", "只有文本解码器", "奖励模型 + PPO"],
        a: 1,
        why: "ViT 看图，Transformer 读字，投影到同一维度。书 §14.2 · p.233–241"
      },
      {
        q: "一批 N 张图 × N 句，对比矩阵的正例在哪？",
        choices: ["每一格都是正例", "对角线：第 i 张图配第 i 句", "只有左上角一格", "随机 10% 的格子"],
        a: 1,
        why: "对角亮，非对角暗。图对字、字对图各算一遍交叉熵。书 §14.3 · 图 14.1、14.4"
      },
      {
        q: "温度系数主要控制什么？",
        choices: ["生成图片的分辨率", "softmax 的尖锐程度", "patch 大小", "KL 惩罚"],
        a: 1,
        why: "可学习温度，代码里常初始化成 log(1/0.07)。书 §14.2 · p.241"
      },
      {
        q: "零样本分类怎么做？",
        choices: ["再训一个线性头", "类别写成句子，图找最像的那句", "必须有每类上万张标注图", "用扩散模型出图再人工看"],
        a: 1,
        why: "一句话当分类器。书 §14.3.6 · p.233–250"
      }
    ],
    ch15: [
      {
        q: "ClipCap 把 CLIP 图像向量变成什么，再交给 GPT？",
        choices: ["一个类别编号", "约 10 个 prefix token", "一张加噪图", "奖励标量"],
        a: 1,
        why: "MLP 映射，拼到文本嵌入前面。书 §15 · 图 15.1 · p.251"
      },
      {
        q: "训练 ClipCap 时 CLIP 通常怎么处理？",
        choices: ["和 GPT 一起从头训", "冻结 CLIP，只训映射和（可选）GPT", "改成 U-Net", "拆掉文本编码器"],
        a: 1,
        why: "冻住图像编码器，取出嵌入。书 §15"
      },
      {
        q: "损失算在哪一段？",
        choices: ["CLIP 的对比矩阵", "只落在文本 token（标题）上", "每个像素的 MSE", "prompt 和图像各一半"],
        a: 1,
        why: "图 15.5–15.6。只对文本算下一 token 损失。书 §15 · p.251–264"
      },
      {
        q: "推理时喂给 GPT 的是什么？",
        choices: ["原图像素", "图像映射出来的 prefix，然后自回归写标题", "chosen/rejected 对", "噪声 xt"],
        a: 1,
        why: "只喂图像映射，自回归写字。书 §15"
      }
    ],
    ch16: [
      {
        q: "扩散的正向过程在干什么？",
        choices: ["从噪声画出图", "逐步加高斯噪声，直到图变成纯噪声", "切 patch", "对比图文"],
        a: 1,
        why: "时刻越大，原图越看不见。书 §16 · 图 16.1–16.2 · p.265"
      },
      {
        q: "训练时网络通常预测什么？",
        choices: ["直接输出一张新图", "加进去的噪声 ε", "类别标签", "下一个 token"],
        a: 1,
        why: "随机抽时刻 t，让网络预测噪声。书 §16"
      },
      {
        q: "U-Net 适合这件事，是因为？",
        choices: ["它只能做文本", "先缩小再放大，输入输出分辨率一致，细节能抄回去", "它就是 Decoder-Only GPT", "它不需要时间步"],
        a: 1,
        why: "同尺寸进、同尺寸出。书 §16 · p.265–278"
      },
      {
        q: "采样（生成）时从哪出发？",
        choices: ["从一张高清图出发再压缩", "从噪声出发，反复减掉预测的噪声", "从 CLS token 出发", "从 SFT 语料出发"],
        a: 1,
        why: "反向走回 x0。书 §16"
      }
    ],
    ch17: [
      {
        q: "正向每步是高斯，连乘之后 xt 相对 x0 是什么？",
        choices: ["变得不可写", "仍是高斯，于是有一步到位的公式", "变成均匀分布", "必须逐步模拟 500 步才能采样 xt"],
        a: 1,
        why: "xt = √ᾱt x0 + √(1−ᾱt) ε。书 §17.1 · 图 17.2 · p.297"
      },
      {
        q: "反向 q(xt−1|xt) 一般怎样？",
        choices: ["也有简单闭式，直接写出来", "一般没有闭式，所以要学一个网络去逼近", "等于正向过程", "就是交叉熵"],
        a: 1,
        why: "图 17.4：反向没有解析解。书 §17.1–17.2 · p.297–310"
      },
      {
        q: "「预测噪声」和「预测原图」的关系？",
        choices: ["完全无关的两件事", "同一件事的两种说法", "一个用于文本，一个用于图像", "预测原图才是对的，预测噪声是错的"],
        a: 1,
        why: "有了 xt 的闭式，两者可以互相改写。书 §17.2"
      },
      {
        q: "训练时不必真走完正向每一步，是因为？",
        choices: ["U-Net 会自动跳步", "有解析解可以一步采样到 xt", "γ 会把中间步抹掉", "只用 t = 0"],
        a: 1,
        why: "这就是「一步到位的 xt」。书 §17.1"
      }
    ],
    ch18: [
      {
        q: "条件扩散里，「条件」通常怎么进网络？",
        choices: ["替换掉噪声", "额外嵌入，加到时间步旁边", "写在文件名里", "只在采样结束后拼接"],
        a: 1,
        why: "类别或文本变成嵌入，和时刻一起告诉 U-Net。书 §18 · p.311"
      },
      {
        q: "分类器指引要额外准备什么？",
        choices: ["一组偏好对", "另训一个分类器，用 ∇ log p(y|xt) 推一把", "冻结的 CLIP 文本塔就够了，不必分类器", "更大的词表"],
        a: 1,
        why: "另训分类器。书 §18 · 图 18.5"
      },
      {
        q: "CFG 的公式直觉是？",
        choices: ["只跑有条件，扔掉无条件", "ε̃ = εuncond + γ (εcond − εuncond)，γ 越大越听条件", "γ 必须等于 0", "把 KL 加到噪声上"],
        a: 1,
        why: "有条件和无条件各预测一次再混合。书 §18"
      },
      {
        q: "Stable Diffusion 把扩散做在哪？",
        choices: ["原始像素上逐步加噪", "潜空间（压缩后再扩散）", "词表 softmax 里", "奖励模型输出上"],
        a: 1,
        why: "在潜空间做这件事，省算力。书 §18"
      }
    ],
    ch19: [
      {
        q: "DALL-E 2 / unCLIP 为什么不直接拿 CLIP 文本嵌入当像素条件？",
        choices: ["文本嵌入维度不对", "先由先验译到 CLIP 图像空间更稳", "必须先做成 patch", "文本编码器是冻住的所以不能用"],
        a: 1,
        why: "文本空间和图像空间虽然对齐，生成时先译到图像嵌入更稳。书 §19 · 图 19.1 · p.337–340"
      },
      {
        q: "三步管道按顺序是？",
        choices: ["解码器 → 先验 → CLIP 文本", "CLIP 文本嵌入 → 先验 → 条件扩散解码器", "SFT → RM → PPO", "加噪 → U-Net → CLS"],
        a: 1,
        why: "句子 → 文本嵌入 → 图像嵌入 → 从噪声出图。书 §19"
      },
      {
        q: "解码器训练时预测什么？条件是什么？",
        choices: ["下一个 token；条件是 prompt", "噪声；条件是先验给出的 CLIP 图像嵌入", "类别；条件是 γ", "chosen 句；条件是 rejected"],
        a: 1,
        why: "图像加噪，网络预测噪声。损失仍是噪声的 MSE。书 §19.3 · 图 19.9"
      },
      {
        q: "一句话收住：文生图在这本书里等于？",
        choices: ["只把 GPT 的词表换成像素", "CLIP 对齐 + 先验翻译 + 条件扩散", "ViT 分类再上色", "GRPO 组内相对"],
        a: 1,
        why: "记住这三截积木。书 §19.3–19.6 · p.352–377"
      }
    ],
    ch20: [
      {
        q: "全书第一条线，LLM 的核心动作是？",
        choices: ["在环境里左右推车", "猜下一个 token，本质是分类", "对比图文对角线", "从噪声里减 ε"],
        a: 1,
        why: "NTP、自监督、交叉熵、Decoder-Only。第一部分。书 §20 · p.379"
      },
      {
        q: "PPO 和 GRPO 对「别走太远 / 怎么当尺子」的分工？",
        choices: ["PPO 用组内相对，GRPO 用 clip", "PPO 把更新按在近端；GRPO 用组内相对省掉 Critic", "两者都必须训奖励模型", "两者都只能用于生图"],
        a: 1,
        why: "策略输出概率；近端用 clip；组内相对当基线。第二部分。书 §20"
      },
      {
        q: "对齐人的三条路，吃的信号分别是？",
        choices: ["都吃像素噪声", "DPO 吃偏好对；PPO 吃 RM + 逐步 KL；GRPO/DAPO 吃规则奖励", "都只吃 SFT 交叉熵", "都必须有价值网络"],
        a: 1,
        why: "第三部分三条路对照。书 §20 · p.379"
      },
      {
        q: "多模态四块的对应关系？",
        choices: ["ViT 生图、CLIP 写标题、扩散看图、ClipCap 对齐", "ViT 看图，CLIP 对齐，ClipCap 图生文，扩散和 DALL-E2 生图", "四块都是 NTP", "四块都要 PPO"],
        a: 1,
        why: "图也是 token。对齐用对比学习，生图用扩散。书 §20 · p.379"
      }
    ]
  };

  function load() {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "{}");
    } catch (e) {
      return {};
    }
  }

  function save(obj) {
    try {
      localStorage.setItem(KEY, JSON.stringify(obj));
    } catch (e) {
      /* ignore quota / private mode */
    }
  }

  function scoreOf(ch, rec, questions) {
    var qs = questions || BANK[ch] || [];
    var picked = (rec && rec.picked) || {};
    var correct = 0;
    var answered = 0;
    qs.forEach(function (item, i) {
      if (picked[i] === undefined || picked[i] === null) return;
      answered += 1;
      if (Number(picked[i]) === item.a) correct += 1;
    });
    return { correct: correct, total: qs.length, answered: answered };
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function paintItem(wrap, item, idx, picked) {
    var locked = picked !== undefined && picked !== null;
    var chosen = locked ? Number(picked) : -1;

    wrap.innerHTML = "";
    wrap.className = "quiz-item";
    wrap.setAttribute("data-i", String(idx));

    var q = el("p", "quiz-q");
    var num = el("b", null, idx + 1 + ".");
    q.appendChild(num);
    q.appendChild(document.createTextNode(" " + item.q));
    wrap.appendChild(q);

    var box = el("div", "quiz-choices");
    item.choices.forEach(function (c, k) {
      var btn = el("button", null, LETTERS.charAt(k) + ". " + c);
      btn.type = "button";
      btn.setAttribute("data-k", String(k));
      if (locked) {
        btn.disabled = true;
        if (k === item.a) btn.classList.add("is-right");
        if (k === chosen && k !== item.a) btn.classList.add("is-wrong");
      }
      box.appendChild(btn);
    });
    wrap.appendChild(box);

    if (locked) {
      var ok = chosen === item.a;
      var why = el("p", "quiz-why " + (ok ? "is-ok" : "is-no"));
      why.textContent = (ok ? "对。" : "不对。正确答案是 " + LETTERS.charAt(item.a) + "。") + " " + item.why;
      wrap.appendChild(why);
    }
  }

  function paintBar(bar, sc) {
    bar.innerHTML = "";
    var left = el("span", null, "点选立刻看对错。做错不锁下一章。");
    var right = el("span", "quiz-count");
    var n = el("span", "n", String(sc.correct));
    right.appendChild(n);
    right.appendChild(document.createTextNode(" / " + sc.total + " 题对"));
    if (sc.answered < sc.total) {
      right.appendChild(document.createTextNode(" · 已答 " + sc.answered));
    }
    bar.appendChild(left);
    bar.appendChild(right);
  }

  function mountChapter() {
    var ch = document.body.getAttribute("data-ch");
    var mount = document.getElementById("quizMount");
    var questions = BANK[ch];
    if (!ch || !mount || !questions || !questions.length) return;

    var all = load();
    var rec = all[ch] || { picked: {} };
    if (!rec.picked) rec.picked = {};

    var bar = el("div", "quiz-bar");
    mount.appendChild(bar);

    var items = questions.map(function (item, idx) {
      var node = el("article");
      paintItem(node, item, idx, rec.picked[idx]);
      mount.appendChild(node);
      return node;
    });

    function refresh() {
      var sc = scoreOf(ch, rec, questions);
      paintBar(bar, sc);
    }
    refresh();

    items.forEach(function (node, idx) {
      node.addEventListener("click", function (ev) {
        var btn = ev.target.closest("button[data-k]");
        if (!btn || btn.disabled) return;
        if (rec.picked[idx] !== undefined && rec.picked[idx] !== null) return;
        var k = Number(btn.getAttribute("data-k"));
        rec.picked[idx] = k;
        all = load();
        all[ch] = {
          picked: rec.picked,
          t: Date.now()
        };
        save(all);
        paintItem(node, questions[idx], idx, k);
        refresh();
      });
    });
  }

  function paintIndex() {
    var all = load();
    var links = document.querySelectorAll(".toc-list a.live");
    Array.prototype.forEach.call(links, function (a) {
      var href = a.getAttribute("href") || "";
      var id = href.replace(".html", "");
      var qs = BANK[id];
      if (!qs) return;
      var sc = scoreOf(id, all[id], qs);
      var slot = a.querySelector(".ch-quiz");
      if (!slot) {
        slot = el("span", "ch-quiz");
        a.appendChild(slot);
      }
      if (sc.answered === 0) {
        slot.textContent = "";
        slot.classList.remove("is-done", "is-mid");
        return;
      }
      slot.textContent = "自测 " + sc.correct + "/" + sc.total;
      slot.classList.toggle("is-done", sc.correct === sc.total && sc.answered === sc.total);
      slot.classList.toggle("is-mid", sc.answered > 0 && sc.correct < sc.total);
    });

    var note = document.getElementById("coverProgress");
    if (!note) return;
    var answeredCh = 0;
    var correctSum = 0;
    var totalSum = 0;
    Object.keys(BANK).forEach(function (id) {
      var sc = scoreOf(id, all[id], BANK[id]);
      if (sc.answered === 0) return;
      answeredCh += 1;
      correctSum += sc.correct;
      totalSum += sc.total;
    });
    if (answeredCh === 0) return;
    var extra = "自测已动过 " + answeredCh + " 章（对 " + correctSum + " / " + totalSum + "）。做错不锁关。";
    var cur = note.textContent || "";
    if (cur.indexOf("自测已动过") === -1) {
      note.textContent = cur
        .replace(/章末可自测，不锁关。?/, "")
        .replace(/章末自测另记分数，不锁关。?/, "")
        .replace(/。?$/, "。") + extra;
    }
  }

  window.GuideQuiz = {
    KEY: KEY,
    BANK: BANK,
    load: load,
    save: save,
    scoreOf: scoreOf
  };

  if (document.body.classList.contains("page-ch")) mountChapter();
  if (document.body.classList.contains("page-index")) paintIndex();
})();
