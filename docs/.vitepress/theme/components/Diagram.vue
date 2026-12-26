<script setup lang="ts">
type DiagName = 'dsh-layers' | 'openclaw-arch' | 'openclaw-boundary' | 'skills-flow' | 'hermes-parts' | 'netty-flow'
defineProps<{ name: DiagName; caption?: string }>()
const HEAD = '<defs><marker id="dga" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path class="dg-ah" d="M0 0 L10 5 L0 10 Z"/></marker></defs>'
</script>

<template>
  <figure class="md-figure article-figure diagram-figure">
    <!-- dsh 配置叠加顺序 -->
    <svg v-if="name === 'dsh-layers'" class="dg-svg" viewBox="0 0 1504 600" role="img" aria-label="dsh 配置叠加顺序四层">
      <g v-html="HEAD" />
      <g v-for="(row, i) in [
        ['01', 'dsh.profile.bundles 里每个 bundle 的 patch'],
        ['02', 'profile 自己的 cordis.patch.yml'],
        ['03', 'home 级 $DSH_HOME/cordis.patch.yml（所有 profile 共享）'],
        ['04', '命令行 --patch <file>']
      ]" :key="i">
        <rect class="dg-b" x="54" :y="46 + i * 114" width="1396" height="82" rx="14" />
        <text class="dg-n" x="92" :y="96 + i * 114">{{ row[0] }}</text>
        <text class="dg-t2" x="160" :y="98 + i * 114">{{ row[1] }}</text>
      </g>
      <text class="dg-s" x="1450" y="566" text-anchor="end">后一层按行整值替换前一层，不做深合并</text>
    </svg>

    <!-- OpenClaw 架构 -->
    <svg v-else-if="name === 'openclaw-arch'" class="dg-svg" viewBox="0 0 1504 600" role="img" aria-label="OpenClaw 架构">
      <g v-html="HEAD" />
      <rect class="dg-b dg-ba" x="40" y="190" width="340" height="190" rx="18" />
      <text class="dg-t" x="210" y="274" text-anchor="middle">消息应用</text>
      <text class="dg-s" x="210" y="344" text-anchor="middle">WhatsApp / Telegram</text>

      <rect class="dg-b dg-bs" x="525" y="175" width="375" height="225" rx="18" />
      <text class="dg-t" x="712" y="262" text-anchor="middle">OpenClaw Gateway</text>
      <text class="dg-s" x="712" y="334" text-anchor="middle">鉴权 · 上下文 · 工具循环</text>

      <rect class="dg-b" x="1075" y="55" width="380" height="145" rx="18" />
      <text class="dg-t" x="1265" y="128" text-anchor="middle">AI 模型</text>
      <text class="dg-s" x="1265" y="182" text-anchor="middle">云端 API 或本地模型</text>

      <rect class="dg-b" x="1075" y="360" width="380" height="145" rx="18" />
      <text class="dg-t" x="1265" y="432" text-anchor="middle">工具</text>
      <text class="dg-s" x="1265" y="486" text-anchor="middle">浏览器 / Shell / API</text>

      <path class="dg-a" d="M382 236 L518 236" />
      <text class="dg-l" x="450" y="218" text-anchor="middle">消息</text>
      <path class="dg-a" d="M523 338 L392 338" />
      <text class="dg-l" x="455" y="364" text-anchor="middle">回复</text>

      <path class="dg-a" d="M898 240 L1066 190" />
      <text class="dg-l" x="975" y="196" text-anchor="middle">请求</text>
      <path class="dg-a" d="M1070 232 L908 268" />
      <text class="dg-l" x="988" y="264" text-anchor="middle">响应</text>

      <path class="dg-a" d="M898 346 L1066 398" />
      <text class="dg-l" x="975" y="392" text-anchor="middle">调用</text>
      <path class="dg-a" d="M1070 452 L908 380" />
      <text class="dg-l" x="990" y="438" text-anchor="middle">结果</text>
    </svg>

    <!-- OpenClaw 数据边界 -->
    <svg v-else-if="name === 'openclaw-boundary'" class="dg-svg" viewBox="0 0 1504 600" role="img" aria-label="OpenClaw 数据边界">
      <g v-html="HEAD" />
      <rect class="dg-bd" x="54" y="64" width="884" height="420" rx="18" />
      <text class="dg-t2" x="94" y="116">你的设备 / VPS</text>

      <rect class="dg-b dg-bs" x="95" y="168" width="400" height="140" rx="16" />
      <text class="dg-t" x="295" y="232" text-anchor="middle">OpenClaw Gateway</text>
      <text class="dg-s" x="295" y="282" text-anchor="middle">一个网关进程</text>

      <rect class="dg-b" x="95" y="376" width="400" height="96" rx="16" />
      <text class="dg-t" x="295" y="436" text-anchor="middle">文件系统 / Shell / 本地库</text>

      <path class="dg-a" d="M295 312 L295 370" />
      <text class="dg-l" x="326" y="348">本地处理</text>

      <path class="dg-a" d="M498 238 L1104 238" />
      <text class="dg-l" x="800" y="216" text-anchor="middle">API 调用（出网）</text>

      <rect class="dg-b dg-ba" x="1110" y="168" width="340" height="140" rx="16" />
      <text class="dg-t" x="1280" y="232" text-anchor="middle">云端模型服务</text>
      <text class="dg-s" x="1280" y="282" text-anchor="middle">你配的模型 API</text>
    </svg>

    <!-- Skills 按需加载流程 -->
    <svg v-else-if="name === 'skills-flow'" class="dg-svg" viewBox="0 0 1504 940" role="img" aria-label="Skills 按需加载流程">
      <g v-html="HEAD" />
      <rect class="dg-b" x="590" y="32" width="280" height="88" rx="14" />
      <text class="dg-t" x="730" y="88" text-anchor="middle">用户请求</text>

      <path class="dg-a" d="M730 122 L730 166" />

      <rect class="dg-b" x="490" y="172" width="500" height="112" rx="14" />
      <text class="dg-t" x="740" y="222" text-anchor="middle">模型看到技能列表</text>
      <text class="dg-s" x="740" y="262" text-anchor="middle">name + description</text>

      <path class="dg-a" d="M730 286 L730 316" />

      <rect class="dg-b dg-ba" x="608" y="320" width="285" height="100" rx="14" />
      <text class="dg-t" x="750" y="382" text-anchor="middle">描述匹配?</text>

      <path class="dg-a" d="M895 370 L1104 370" />
      <text class="dg-l" x="955" y="352" text-anchor="middle">否</text>

      <rect class="dg-b" x="1110" y="320" width="310" height="100" rx="14" />
      <text class="dg-t" x="1265" y="382" text-anchor="middle">普通对话</text>

      <path class="dg-a" d="M730 422 L730 466" />
      <text class="dg-l" x="758" y="450">是</text>

      <rect class="dg-b" x="525" y="470" width="430" height="100" rx="14" />
      <text class="dg-t" x="740" y="532" text-anchor="middle">读取 SKILL.md 正文</text>

      <path class="dg-a" d="M740 572 L740 598" />

      <rect class="dg-b dg-ba" x="525" y="602" width="430" height="100" rx="14" />
      <text class="dg-t" x="740" y="664" text-anchor="middle">正文引用其他文件?</text>

      <path class="dg-a" d="M957 652 L1104 652" />
      <text class="dg-l" x="1012" y="634" text-anchor="middle">是</text>

      <rect class="dg-b" x="1110" y="598" width="310" height="110" rx="14" />
      <text class="dg-t2" x="1265" y="646" text-anchor="middle">按需读取</text>
      <text class="dg-s" x="1265" y="688" text-anchor="middle">脚本 / 模板</text>

      <path class="dg-a" d="M740 704 L740 766" />
      <text class="dg-l" x="768" y="746">否</text>

      <rect class="dg-b" x="525" y="770" width="430" height="100" rx="14" />
      <text class="dg-t" x="740" y="832" text-anchor="middle">按步骤执行</text>

      <path class="dg-a" d="M1265 710 L1265 820 L960 820" />
    </svg>

    <!-- Hermes Agent 六个部件 -->
    <svg v-else-if="name === 'hermes-parts'" class="dg-svg" viewBox="0 0 1504 684" role="img" aria-label="Hermes Agent 六个部件">
      <g v-html="HEAD" />
      <rect class="dg-b dg-ba" x="40" y="248" width="360" height="214" rx="18" />
      <text class="dg-t" x="220" y="336" text-anchor="middle">消息平台</text>
      <text class="dg-s" x="220" y="396" text-anchor="middle">Telegram / Discord</text>
      <text class="dg-s" x="220" y="430" text-anchor="middle">Slack / WhatsApp…</text>

      <path class="dg-a" d="M402 322 L508 322" />
      <text class="dg-l" x="460" y="300" text-anchor="middle">消息</text>
      <path class="dg-a" d="M512 404 L412 404" />
      <text class="dg-l" x="460" y="438" text-anchor="middle">回复</text>

      <rect class="dg-b dg-bs" x="512" y="240" width="360" height="230" rx="18" />
      <text class="dg-t" x="692" y="328" text-anchor="middle" style="font-size:36px">Gateway</text>
      <text class="dg-s" x="692" y="396" text-anchor="middle">一个进程</text>
      <text class="dg-s" x="692" y="432" text-anchor="middle">~/.hermes 目录</text>

      <g v-for="(label, i) in ['模型层', '工具层', '记忆', '技能库', '调度']" :key="i">
        <rect class="dg-b" x="1005" :y="34 + i * 128" width="440" height="86" rx="16" />
        <text class="dg-t2" x="1042" :y="90 + i * 128">{{ label }}</text>
      </g>
      <path v-for="(i) in [0, 1, 2, 3, 4]" :key="'l' + i" class="dg-a"
        :d="`M875 ${352} L1000 ${77 + i * 128 + 0}`" />
    </svg>

    <!-- Netty 连接建立后的数据走向 -->
    <svg v-else-if="name === 'netty-flow'" class="dg-svg" viewBox="0 0 1504 500" role="img" aria-label="Netty 连接建立后的数据走向">
      <g v-html="HEAD" />
      <g v-for="(t, i) in ['boss EventLoopGroup', 'NioServerSocketChannel', 'worker EventLoopGroup', 'EventLoop']" :key="i">
        <rect class="dg-b" :x="[30, 400, 770, 1140][i]" y="48" width="330" height="88" rx="14" />
        <text class="dg-t3" :x="[195, 565, 935, 1305][i]" y="102" text-anchor="middle">{{ t }}</text>
      </g>
      <path class="dg-a" d="M360 92 L398 92" />
      <path class="dg-a" d="M732 92 L768 92" />
      <path class="dg-a" d="M1102 92 L1138 92" />

      <path class="dg-a" d="M1305 138 L1305 286" />

      <g>
        <rect class="dg-b" x="30" y="292" width="330" height="104" rx="14" />
        <text class="dg-t3" x="195" y="352" text-anchor="middle">OutboundHandler 链</text>
        <rect class="dg-b" x="400" y="292" width="330" height="104" rx="14" />
        <text class="dg-t3" x="565" y="352" text-anchor="middle">InboundHandler 链</text>
        <rect class="dg-b" x="770" y="292" width="330" height="104" rx="14" />
        <text class="dg-t3" x="935" y="352" text-anchor="middle">ChannelPipeline</text>
        <rect class="dg-b" x="1140" y="292" width="330" height="104" rx="14" />
        <text class="dg-t3" x="1305" y="338" text-anchor="middle">Channel 注册到</text>
        <text class="dg-s" x="1305" y="372" text-anchor="middle">Selector</text>
      </g>
      <path class="dg-a" d="M1138 344 L1104 344" />
      <path class="dg-a" d="M768 344 L736 344" />
      <path class="dg-a" d="M396 344 L364 344" />
    </svg>

    <figcaption v-if="caption">{{ caption }}</figcaption>
  </figure>
</template>
