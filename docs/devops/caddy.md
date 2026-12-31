---
isTimeLine: true
title: Caddy 上线：证书、反代与排错
description: 从域名配好就自动申请证书、rate_limit 却报 unrecognized directive 两个现场出发，讲自动 HTTPS 的前提与失败原因、反向代理与负载均衡配置、插件必须编译进二进制带来的指令缺失、指令顺序与常用中间件，以及 validate/reload 和管理 API 的运维用法。
date: 2024-05-15
updated: 2026-12-31
tags:
- Web服务器
- Caddy
- HTTPS
- 反向代理
categories:
- DevOps 运维
- DevOps
- Caddy
head:
- - meta
  - name: keywords
    content: Caddy, Caddyfile, 自动 HTTPS, 反向代理, caddy validate, caddy reload, encode gzip
---

# Caddy 上线：证书、反代与排错

域名写进 Caddyfile、80/443 开着，Caddy 就会自动申请并续期证书；但同一份配置里写 `rate_limit`，得到的却是 `Error: adapting config using caddyfile: unrecognized directive: rate_limit`。

## 默认就 HTTPS：插件却要编译

Caddy 用 Go 编写，和 Nginx、Apache 最大的区别在默认行为：域名配置好后自动申请并续期证书，不需要额外写任何 TLS 指令；配置文件是 Caddyfile（也有 JSON 原生格式），几十行就能表达常见需求。单个二进制意味着插件在编译时选定，这和 Nginx 的模块化思路不同，会带来「指令存在但不可用」的问题，代价是插件必须自定义编译，`xcaddy build` 是常用操作。

## rate_limit 报错：先查模块再查语法

Debian/Ubuntu 推荐用官方源安装，把 keyring 和源列表配好再装包。完整命令如下：

```bash
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update
sudo apt install caddy
```

macOS 用 `brew` 安装，装完同样是单个二进制：

```bash
brew install caddy
```

需要额外插件时从源码构建。`go install` 和 `xcaddy build` 是两条常用路径：

```bash
go install github.com/caddyserver/caddy/v2/cmd/caddy@latest
# 或者用 xcaddy 打插件
xcaddy build --with github.com/caddyserver/ratelimit
```

注意 `go get` 的旧写法在 Go 1.17 之后不再用于安装可执行文件，`go install ...@version` 才是现在的安装方式。直接在配置里写 `rate_limit` 会报错：

```
Error: adapting config using caddyfile: unrecognized directive: rate_limit
```

它来自第三方插件 `github.com/mholt/caddy-ratelimit`，得用 `xcaddy build --with github.com/mholt/caddy-ratelimit` 重新编译才能用，这是「教程能跑、本机报错」最常见的原因。Caddy 的指令集取决于编译时选了哪些模块，`caddy list-modules` 可以列出当前二进制实际有什么，排查「指令不认」时先确认模块是否存在，再怀疑语法。

## 最小 Caddyfile：域名与文件服务

最小的静态站点配置只有三件事：匹配域名、设置根目录、开启静态文件服务。对应的 Caddyfile 如下：

```caddyfile
example.com {
    root * /var/www/example.com
    file_server
}
```

`*` 在这里表示「匹配所有请求」，是路径匹配器，不是通配域名。这种组合就是静态站点和博客的完整配置，证书全自动，`root` 指到站点目录、`file_server` 负责出文件。

## 卡在 obtaining certificate：80/443 与 DNS

不需要写 `tls` 指令，只要 Caddyfile 里出现的是一个域名，且 80/443 可从公网访问，Caddy 就会自动申请并续期证书：先向 Let's Encrypt 或 ZeroSSL 申请证书（ACME），自动完成 HTTP-01 或 TLS-ALPN-01 校验，到期前自动续期。多个域名块写在同一 Caddyfile 时，证书各自独立申请。

| 现象 | 原因 |
|---|---|
| 一直卡在 `obtaining certificate` | 80/443 被防火墙或云安全组挡住 |
| 申请成功但浏览器报证书错误 | 域名解析没指向本机，或中间有 CDN 回源配置错误 |
| 内网域名申请失败 | 内网域名无法完成 ACME 校验，需要 DNS-01 挑战或自签证书 |

自定义证书（内网、已有证书）才需要 `tls`。示例：

```caddyfile
internal.example.com {
    tls /etc/caddy/certs/cert.pem /etc/caddy/certs/key.pem
    root * /var/www
    file_server
}
```

本地/内网想用 Caddy 自签也可以。在全局块写 `local_certs`：

```caddyfile
{
    local_certs
}
```

## 反代：一行转发与多后端

把内网服务（面板、API、数据库管理界面）暴露到域名，一行 `reverse_proxy` 就能省掉单独的 Nginx。最小配置如下：

```caddyfile
example.com {
    reverse_proxy localhost:8080
}
```

多后端加负载均衡策略时可以这样配。`lb_policy` 可选 `least_conn`、`ip_hash`、`random`、`first`，`health_uri` 和 `health_interval` 做健康检查：

```caddyfile
example.com {
    reverse_proxy 10.0.0.1:8080 10.0.0.2:8080 {
        lb_policy round_robin   # 可选 least_conn / ip_hash / random / first
        health_uri /health
        health_interval 10s
    }
}
```

反代默认透传 `X-Forwarded-For`、`X-Forwarded-Proto`，后端拿真实 IP 不用额外配置，WebSocket 也自动支持，无需处理 `Upgrade` 头。上游是 HTTPS 时用 `reverse_proxy https://backend:8443`，自签证书加 `transport http { tls_insecure_skip_verify }`，仅测试环境使用。

## 指令顺序与常用中间件

Caddy 的指令按固定顺序执行，`encode` → `reverse_proxy` 这类都有内建顺序，配置里怎么写不决定谁先跑。要强制自定义顺序时用 `route`，把匹配和处理器包进一个块：

```caddyfile
example.com {
    route /api/* {
        reverse_proxy localhost:8080
    }
    route {
        root * /var/www/example.com
        file_server
    }
}
```

`gzip` 指令在 v2 里已被 `encode` 取代，写成 `encode zstd gzip` 就能同时开两种压缩。完整配置如下：

```caddyfile
example.com {
    encode zstd gzip
    root * /var/www
    file_server
}
```

常见中间件可以叠在同一个站点块里：安全响应头、访问日志和静态压缩文件优先。下面的配置同时打开了这三样：

```caddyfile
example.com {
    # 安全响应头
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "DENY"
        -Server
    }

    # 访问日志（JSON 行格式）
    log {
        output file /var/log/caddy/access.log {
            roll_size 50mb
            roll_keep 5
        }
    }

    # 静态压缩文件优先
    root * /var/www
    file_server {
        precompressed zstd gzip
    }
}
```

## 改完配置：validate 再 reload

修改配置后直接 `restart` 会中断连接，`reload` 是零停机的方式，`validate` 则能在重载前抓出语法错误，避免服务起不来。两条命令的用法如下：

```bash
caddy validate --config /etc/caddy/Caddyfile   # 只校验，不生效
sudo systemctl reload caddy                    # 平滑重载，不断连接
```

Caddyfile 有统一格式，改完跑一次 `caddy fmt` 就能对齐缩进和括号。加上 `--overwrite` 直接写回文件：

```bash
caddy fmt --overwrite /etc/caddy/Caddyfile
```

排查「指令不认」时，先确认模块是否存在，再怀疑语法。当前二进制支持哪些模块可以用 `caddy list-modules` 过滤：

```bash
caddy list-modules | grep -i ratelimit
```

Caddy 在 `localhost:2019` 暴露配置 API，`caddy reload` 实际就是向它 POST 配置，容器化部署时这条路径也是做动态配置的入口。查看当前生效配置和 Prometheus 指标分别用两个接口：

```bash
curl localhost:2019/config/          # 查看当前生效配置
curl localhost:2019/metrics          # Prometheus 指标
```

## 本地预览：file-server 与 reverse-proxy

本地开发不用写配置文件。`caddy file-server --browse` 一行起静态服务并带目录浏览，`caddy reverse-proxy --from :80 --to :3000` 一行反代到本地端口。

## 相关阅读

- [Docker 上线：镜像、数据与排障](/devops/docker)：用 compose 起服务再交给 Caddy 反代
- [K8s 接管容器：对象、网络与排障](/devops/k8s)：多副本部署时的入口与证书
- [Next.js 16：路由、缓存与边界](/frontend/nextjs)：前端服务的生产部署方式

## 参考

- [Caddy 官方文档](https://caddyserver.com/docs/)
- [Caddyfile 指令参考](https://caddyserver.com/docs/caddyfile/directives)
- [自动 HTTPS 说明](https://caddyserver.com/docs/automatic-https)
- [caddy-ratelimit 插件](https://github.com/mholt/caddy-ratelimit)
