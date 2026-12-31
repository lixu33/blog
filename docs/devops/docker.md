---
isTimeLine: true
sticky: 4
title: Docker 生产落地笔记：镜像瘦身、数据持久化与线上排障
description: 从改一行代码要重装依赖、镜像动辄 1.2 GB、容器一删数据全丢三个现场出发，讲镜像分层与构建缓存、多阶段 Dockerfile、命名卷与绑定挂载，以及秒退、端口不通、docker stop 卡 10 秒的排查顺序。
date: 2024-05-17
updated: 2026-12-31
tags:
- Docker
- DevOps
- 微服务
categories:
- DevOps 运维
- 容器化技术
head:
- - meta
  - name: keywords
    content: Docker, Dockerfile, 镜像分层, overlay2, namespace, cgroup, 数据卷, 多阶段构建
---

# Docker 生产落地笔记：镜像瘦身、数据持久化与线上排障

本地跑得好好的项目，一上服务器就因为 glibc 或 Node 版本不一致直接报错；好不容易打出来的镜像动辄 1.2 GB，每次发布 `docker pull` 都要等上好几分钟；更要命的是容器一重启，写在里面的数据全没了。

## 改一行代码重装十分钟依赖：摸清分层与构建缓存

每次改了一行业务代码重新打包，都要重新跑一遍 `npm ci` 等上好几分钟，问题多半出在没利用好构建缓存。

Docker 镜像由若干只读层叠加而成，容器启动时只会在最上面额外加一层可写层。在底层文件系统为 ext4 或 xfs 的 Linux 环境中，默认使用的 `overlay2` 存储驱动会通过写时复制（Copy-on-Write）处理读写：当容器修改某个文件时，系统会先把它从下层只读镜像拷贝到顶部可写层再做改动。多个镜像共用同一基础镜像时，底层只读文件直接共享，磁盘和拉取流量都能省下来；但代价是容器内频繁写入小文件时会有拷贝开销，性能不如宿主机，因此数据库这类高频写入应用必须把数据目录挂载出来。Docker 打包时会按指令逐条核对缓存，只要某条指令的文本或 `COPY` 进来的文件发生变化，这一层以及后面所有层的缓存都会作废。

| 指令 | 缓存何时失效 |
|---|---|
| `COPY package*.json ./` | 只有这两个文件内容变了 |
| `RUN npm ci` | 上一条失效，或命令文本变了 |
| `COPY . .` | 任意源码改动 |

因此在编排构建步骤时，应该先拷贝依赖清单并安装依赖，最后再拷贝业务源码。如果图省事一上来就执行 `COPY . .`，哪怕只改了一个注释，也会触发后面全部依赖的重新安装。

把无关文件挡在构建上下文之外，既能防止它们误触缓存失效，也能避免把庞大的 `node_modules` 或 `.git` 传给守护进程拖慢打包。在项目根目录放一份 `.dockerignore` 即可：

```text
node_modules
.git
dist
*.log
```

准备好这些文件后，执行 `docker build -t name:tag .` 就能打出镜像。

## 镜像动辄 1.2 GB：写一份能进生产的 Dockerfile

直接拿完整的官方镜像打包，编译工具链和源码全留在里面，镜像很容易膨胀到 1.2 GB 以上，拉取慢，留在镜像里的工具链和源码也扩大了攻击面。把编译环境和运行环境彻底拆开，靠的是多阶段构建：

```dockerfile
FROM node:24-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/app.js ./
USER node
EXPOSE 3000
CMD ["node", "app.js"]
```

基础镜像选 `FROM node:24-slim` 而不是更小的 `alpine`，这里面有个很实际的权衡：`slim` 虽然比完整版多几十 MB，但底层依然是标准的 glibc，原生模块拿来就能用；`alpine` 换成了 musl，遇到带预编译二进制包的依赖时，运行时很容易报找不到符号的错误。glibc 和 Node 版本正是在这一步彻底锁死的。依赖安装环节建议用 `npm ci` 替代 `npm install`，它会严格按 `package-lock.json` 还原环境，防止构建过程中意外改写 lock 文件导致线上线下版本不一致。

运行时还有几个容易踩的坑：
- 别用 root 跑进程：容器默认就是 root 身份，万一发生容器逃逸，影响范围会直接扩大到宿主机，加上 `USER node` 能把权限收紧。
- EXPOSE 不会真映射端口：`EXPOSE 3000` 只是在镜像元数据里声明端口，起文档提示作用，并不会真的把端口映射到宿主机，对外提供服务必须在 `docker run` 时传 `-p` 参数。
- CMD 很容易被覆盖：一个 Dockerfile 里只有最后一个 `CMD` 会生效，运行容器时跟在镜像名后面的参数（比如 `docker run image sh`）会直接顶掉 `CMD`；而 `ENTRYPOINT` 用来固定主程序，运行时追加的参数只会传给它当命令行参数。

## 容器一删数据全丢：命名卷还是绑定挂载

容器顶部那层可写层是随容器生灭的，一旦删掉容器，写在里面的业务数据也就跟着没了。持久化数据必须交由宿主机保管，启动容器时通常用 `-v` 把存储挂载进去：

```bash
docker run -d --name app \
  -p 8080:3000 \
  -v app-data:/app/data \
  -e NODE_ENV=production \
  --restart unless-stopped \
  my-node-app
```

实战中挂载主要有两种选法，适用场景完全不同：
- 命名卷（`-v app-data:/app/data`）：数据由 Docker 统一托管在 `/var/lib/docker/volumes/` 下，删容器时卷依然保留（只有显式执行 `docker volume rm` 才会清理）。不用操心宿主机目录权限，适合存放数据库或需要定期备份的线上数据。
- 绑定挂载（`-v $(pwd)/data:/app/data`）：直接把宿主机上的指定目录映射进容器，改完代码容器里立刻生效，本地开发调试非常顺手。不过线上用它容易撞上宿主机目录权限不一致或 SELinux 标签拦截，在开启 SELinux 的系统上通常得在末尾补上 `:z` 后缀。

## 给镜像再挤挤水分：清理残留与空间排查

换用 `slim` 基础镜像加上多阶段构建，往往就能把 1.2 GB 的体积砍掉一大半。如果还需要在 Debian 系镜像里装系统工具，务必把更新索引、安装软件和清理缓存合并在一条 `RUN` 指令里：

```dockerfile
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
```

要是把 `apt-get update` 和 `apt-get install` 拆成两条独立的 `RUN`，不仅白白多出一层，过期的包索引还会永久留在下层镜像里删不掉。日常排查镜像哪里占空间时，先用 `docker history <image>` 看每一层的增量大小，想看具体是哪个文件占地方可以借助 `dive` 工具；要统计本机所有镜像、容器和卷的总磁盘占用，直接运行 `docker system df` 即可。

## 线上排障手册：秒退、端口不通与 stop 卡 10 秒

### 先理清容器到底是个啥进程

排查容器故障前，得先抛掉「容器是一台轻量级虚拟机」的误解。容器本质上是宿主机上的一个普通 Linux 进程，没有独立内核，只是靠内核的 namespace 隔开视线、靠 cgroup 掐住资源上限。

早期 Docker（0.9 之前）确实直接调用 LXC 管理容器，后来换成了自研的 libcontainer，并在 2015 年将其捐献给 OCI 演化为今天的 runc。如今一条完整的容器启动链路是这样的：

```text
docker CLI → dockerd → containerd → containerd-shim → runc → 容器进程
```

其中 runc 只负责按 OCI 规范把进程拉起来、配好隔离和限额，任务一完成它自己就退出了，后续由 containerd-shim 托管容器进程，所以「Docker 基于 LXC」早就是老黄历了。

namespace 管的是「进程能看见什么」，比如 PID 让容器拥有独立的 1 号进程，NET 隔开独立的网卡、IP、端口与路由表，MNT 管理挂载点视图，再加上 UTS（主机名）、IPC（进程间通信）和 USER（UID 映射），让进程以为自己独占了一台机器。cgroup 管的是「进程能用多少资源」，启动时可以直接掐死内存和 CPU 上限：

```bash
docker run -d --memory 512m --memory-swap 512m --cpus 1.5 nginx
```

`--memory-swap` 如果不填，默认是 `--memory` 的两倍，想彻底禁用 swap 必须把这两个值设成一模一样。在 cgroup v2 环境下，这些限制统一由 systemd 的 `docker-<id>.scope` 单元管理，`docker stats` 看到的实时资源占用就是从这里读出来的。正因为 namespace 和 cgroup 都是 Linux 内核原生特性，在 macOS 和 Windows 上跑 Docker Desktop 时，底层其实偷偷起了一层轻量级虚拟机，文件挂载和网络转发都会多出一层开销。

### 启动就退出（Exit Code 137 与进程保活）

容器的生命周期完全绑定在内部的 PID 1 进程上，1 号进程一结束容器立刻退出。`docker run -d` 只是把进程丢到后台，并不会把一个执行完就结束的命令变成常驻服务。

遇到容器刚启动就退出的情况，直接敲 `docker ps` 是看不到的（它只列运行中的容器），得带上 `-a` 查退出码，再配合日志定位：

```bash
docker ps -a                    # 看 STATUS 里的退出码
docker logs <id>                # 前台输出，应用崩溃的堆栈在这里
docker inspect <id> --format '{{.State.ExitCode}} {{.State.OOMKilled}}'
```

程序启动报错的堆栈通常直接打在 `docker logs` 里，调试时也可以加 `-f --tail 100` 持续盯日志。如果退出码是 `137`，说明进程收到了 `SIGKILL` 强制终止信号，接着看 `docker inspect` 输出，只要 `OOMKilled` 是 `true`，基本就能实锤是内存超限被内核强杀了；平时用 `docker exec -it <id> sh` 进容器提示容器未运行，也是因为主进程早退出了。

### 端口映射了却死活连不上

外部访问不到容器里的服务，排查顺序很固定：先看 `docker run` 有没有漏加 `-p` 参数，`-p 8080:3000` 遵循的是「宿主机端口:容器端口」的映射规则，不写宿主机 IP 时默认监听 `0.0.0.0`，写成 `-p 127.0.0.1:8080:3000` 则只有宿主机本机能连。

如果确认端口映射没写错，但请求还是被拒绝，十有八九是容器里的应用绑定在了 `127.0.0.1` 上。容器的回环网卡和宿主机是完全隔离的，应用必须监听在 `0.0.0.0` 上，才能接到宿主机转发进来的流量。

### 执行 docker stop 每次都要苦等 10 秒

容器里的 1 号进程不仅要负责回收僵尸进程，还得接管系统发来的退出信号。很多业务进程自己没监听 `SIGTERM` 信号，或者被一层 shell 包装后信号没透传下去；这时执行 `docker stop`，Docker 发出 `SIGTERM` 后得不到响应，只能干等 10 秒超时，最后发 `SIGKILL` 强行杀进程。现象就是每次 stop 都要卡满 10 秒，严重时还会导致内存里的数据来不及落盘。

要避开这个问题，最省事的办法是在 `docker run` 时加上 `--init` 参数，让轻量级的 tini 接管 1 号进程帮忙转发信号；追求彻底的话，就在业务代码里补全对 `SIGTERM` 的优雅退出监听。

### 顺手解决的几个高频小毛病

- 构建时 `COPY` 报错找不到文件：检查一下是不是被 `.dockerignore` 误杀了，或者路径没有按构建上下文的根目录来写。
- 服务器磁盘莫名其妙见底：多半是反复打包留下的悬空镜像（dangling images）和没清理的旧容器越积越多，用 `docker system df` 确认后，删容器用 `docker rm`、删镜像用 `docker rmi`，或者直接跑 `docker system prune` 清理闲置对象。
- 容器里中文乱码或日志时间差 8 小时：精简基础镜像为了省空间普遍砍掉了 `tzdata` 和 `locale`，需要自己在构建阶段装好并配上 `TZ` 环境变量。

## 相关阅读

- [Kubernetes 入门指南](/devops/k8s)：镜像进集群之后的调度、服务发现与排障
- [Caddy 入门：自动 HTTPS 与反向代理](/devops/caddy)：容器里跑 Web 服务时，反代和证书交给它
- [Spring Boot 自动配置与启动流程](/backend/springBoot)：把应用打成镜像前的构建与配置加载

## 参考

- [Docker 构建最佳实践](https://docs.docker.com/build/building/best-practices/)
- [Dockerfile 参考](https://docs.docker.com/reference/dockerfile/)
- [overlay2 存储驱动](https://docs.docker.com/engine/storage/drivers/overlayfs-driver)
- [docker container run 命令参考](https://docs.docker.com/reference/cli/docker/container/run/)
