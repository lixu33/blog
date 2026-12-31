---
isTimeLine: true
title: "Getting Started with Caddy: Automatic HTTPS and Reverse Proxy"
description: Installing Caddy v2, basic Caddyfile syntax, and reverse proxy configuration. Focuses on the trigger conditions for automatic HTTPS, why the tls directive is unnecessary, why rate_limit fails at startup, and the correct use of validate/reload.
date: 2024-05-15
updated: 2026-12-30
tags:
- Web server
- Caddy
- HTTPS
- Reverse proxy
categories:
- DevOps Operations
- DevOps
- Caddy
head:
- - meta
  - name: keywords
    content: Caddy,Caddyfile,Automatic HTTPS,Reverse proxy,caddy validate,caddy reload,encode gzip
translatedFrom: d84261591fcf8e76
---
# Getting Started with Caddy: Automatic HTTPS and Reverse Proxy

Caddy automatically obtains and renews certificates by default; once the domain is configured, it just works. The prerequisites are that ports 80/443 are reachable from the public internet and that the required modules are actually compiled into the binary—these two factors determine whether following a tutorial will go smoothly or get you stuck.

## How Caddy Differs from Other Web Servers

Caddy is written in Go, and its biggest difference from Nginx/Apache is its **default behavior**.

- Once a domain is configured, certificates are obtained and renewed automatically, with no extra TLS directives required
- The config file is a Caddyfile (a native JSON format also exists), and a few dozen lines cover common needs
- A single binary with plugins selected at compile time (this differs from Nginx's modular approach and leads to the "directive exists but isn't available" problem—see "Check Which Directives the Current Binary Supports")

The trade-off: plugins must be custom-compiled, so `xcaddy build` is a common operation.

## Installation

On Debian/Ubuntu, installing from the official repository is recommended.

```bash
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update
sudo apt install caddy
```

On macOS, install with `brew`.

```bash
brew install caddy
```

When you need extra plugins, build from source.

```bash
go install github.com/caddyserver/caddy/v2/cmd/caddy@latest
# 或者用 xcaddy 打插件
xcaddy build --with github.com/caddyserver/ratelimit
```

Note that the old `go get` approach has not been used for installing executables since Go 1.17. `go install ...@version` is the current way to install.

## Minimal Caddyfile Example

```caddyfile
example.com {
    root * /var/www/example.com
    file_server
}
```

Three things: match the domain, set the root directory, and enable static file serving.

Here `*` means "match all requests"—it's a path matcher, not a wildcard domain.

## Automatic HTTPS: When Does It Trigger?

You don't need to write a `tls` directive. As long as a domain name appears in the Caddyfile (and ports 80/443 are reachable from the public internet), Caddy will automatically obtain and renew certificates.

1. Request a certificate from Let's Encrypt or ZeroSSL (ACME)
2. Automatically complete the HTTP-01 or TLS-ALPN-01 challenge
3. Automatically renew before expiry

Most automatic HTTPS failures come from these situations.

| Symptom | Cause |
|---|---|
| Stuck on `obtaining certificate` forever | Ports 80/443 are blocked by a firewall or cloud security group |
| Certificate issued but the browser reports a certificate error | DNS doesn't point to this machine, or there's a misconfigured CDN origin pull in between |
| Internal domain issuance fails | Internal domains can't complete ACME validation; you need a DNS-01 challenge or a self-signed certificate |

You only need `tls` for custom certificates (internal networks, existing certificates).

```caddyfile
internal.example.com {
    tls /etc/caddy/certs/cert.pem /etc/caddy/certs/key.pem
    root * /var/www
    file_server
}
```

If you want Caddy to self-sign for local/internal use, that's possible too.

```caddyfile
{
    local_certs
}
```

## Reverse Proxy

```caddyfile
example.com {
    reverse_proxy localhost:8080
}
```

Multiple backends and load balancing policies can be configured like this.

```caddyfile
example.com {
    reverse_proxy 10.0.0.1:8080 10.0.0.2:8080 {
        lb_policy round_robin   # 可选 least_conn / ip_hash / random / first
        health_uri /health
        health_interval 10s
    }
}
```

A few practical notes on reverse proxying:

- `X-Forwarded-For` and `X-Forwarded-Proto` are passed through automatically, so the backend gets the real IP without extra configuration
- WebSocket is supported automatically, with no need to handle the `Upgrade` header
- When the upstream is HTTPS, use `reverse_proxy https://backend:8443`; for self-signed certificates, add `transport http { tls_insecure_skip_verify }` (test environments only)

## Routing and Middleware

Caddy's directives execute in a fixed order (there's a built-in order, e.g. `encode` → `reverse_proxy`); use `route` when you need to force a custom order.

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

### Compression

In v2, the `gzip` directive has been superseded by `encode`.

```caddyfile
example.com {
    encode zstd gzip
    root * /var/www
    file_server
}
```

### Common Middleware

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

### `rate_limit` Is Not a Built-in Directive

Writing `rate_limit` directly will produce an error.

```
Error: adapting config using caddyfile: unrecognized directive: rate_limit
```

It comes from the third-party plugin `github.com/mholt/caddy-ratelimit`, and you must rebuild with `xcaddy build --with github.com/mholt/caddy-ratelimit` to use it. This is the most common cause of "the tutorial works, but my machine throws an error." Caddy's directive set depends on which modules were selected at compile time, and `caddy list-modules` lists what the current binary actually contains.

## Operational Tips

### Validate Before Reloading

```bash
caddy validate --config /etc/caddy/Caddyfile   # 只校验，不生效
sudo systemctl reload caddy                    # 平滑重载，不断连接
```

Running `restart` directly after changing the config drops connections; `reload` is the zero-downtime approach. `validate` catches syntax errors before the reload, so the service doesn't fail to start.

### Formatting

```bash
caddy fmt --overwrite /etc/caddy/Caddyfile
```

### Check Which Directives the Current Binary Supports

```bash
caddy list-modules | grep -i ratelimit
```

When troubleshooting an "unrecognized directive" error, first confirm the module exists before suspecting the syntax.

### Admin API

Caddy exposes a config API at `localhost:2019`; `caddy reload` actually POSTs the config to it.

```bash
curl localhost:2019/config/          # 查看当前生效配置
curl localhost:2019/metrics          # Prometheus 指标
```

This endpoint is also the entry point for dynamic configuration in containerized deployments.

## Typical Use Cases

- Static sites / blogs: `root` + `file_server`, with fully automatic certificates
- Reverse proxy: expose internal services (panels, APIs, database admin UIs) under a domain, avoiding a separate Nginx
- Local development: spin up a server with one line, `caddy file-server --browse`, or `caddy reverse-proxy --from :80 --to :3000`
- Multiple sites coexisting: write multiple site blocks in one Caddyfile, with certificates requested independently for each

## Related Reading

- [Docker from Beginner to Practice](/en/devops/docker): start services with compose and hand them to Caddy for reverse proxying
- [Kubernetes Getting Started Guide](/en/devops/k8s): ingress and certificates in multi-replica deployments
- [Getting Started with Full-Stack Next.js Applications](/en/frontend/nextjs): production deployment for frontend services

## References

- [Caddy Official Documentation](https://caddyserver.com/docs/)
- [Caddyfile Directive Reference](https://caddyserver.com/docs/caddyfile/directives)
- [Automatic HTTPS Documentation](https://caddyserver.com/docs/automatic-https)
- [caddy-ratelimit Plugin](https://github.com/mholt/caddy-ratelimit)