---
isTimeLine: true
title: "Caddy Goes Live: Certificates, Reverse Proxy, and Troubleshooting"
description: Starting from two real-world cases—automatic certificate issuance once a domain is configured, and rate_limit reporting an unrecognized directive—this post covers the prerequisites and failure causes of automatic HTTPS, reverse proxy and load balancing configuration, missing directives caused by plugins needing to be compiled into the binary, directive ordering and common middleware, and operational usage of validate/reload and the admin API.
date: 2024-05-15
updated: 2026-12-31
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
translatedFrom: 38ad4e5dad39f62d
---
# Caddy Goes Live: Certificates, Reverse Proxy, and Troubleshooting

Once a domain is added to the Caddyfile and ports 80/443 are open, Caddy automatically obtains and renews certificates; but writing `rate_limit` in the same configuration produces `Error: adapting config using caddyfile: unrecognized directive: rate_limit`.

## HTTPS by Default: Plugins, However, Must Be Compiled In

Caddy is written in Go. Its biggest difference from Nginx and Apache is its default behavior: once a domain is configured, it automatically obtains and renews certificates without any extra TLS directives; the configuration file is the Caddyfile (a native JSON format is also available), and a few dozen lines can express common requirements. A single binary means plugins are selected at compile time, which differs from Nginx's modular approach and leads to "the directive exists but is unavailable" issues; the trade-off is that plugins must be custom-compiled, and `xcaddy build` is a common operation.

## rate_limit Error: Check the Module First, Then the Syntax

On Debian/Ubuntu, installing from the official repository is recommended: configure the keyring and sources list, then install the package. The full commands are:

```bash
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update
sudo apt install caddy
```

On macOS, install with `brew`; the result is likewise a single binary:

```bash
brew install caddy
```

When extra plugins are needed, build from source. `go install` and `xcaddy build` are two common paths:

```bash
go install github.com/caddyserver/caddy/v2/cmd/caddy@latest
# 或者用 xcaddy 打插件
xcaddy build --with github.com/caddyserver/ratelimit
```

Note that the old `go get` form has not been used to install executables since Go 1.17; `go install ...@version` is now the installation method. Writing `rate_limit` directly in the configuration produces an error:

```
Error: adapting config using caddyfile: unrecognized directive: rate_limit
```

It comes from the third-party plugin `github.com/mholt/caddy-ratelimit`, and must be compiled in again with `xcaddy build --with github.com/mholt/caddy-ratelimit` before it can be used. This is the most common reason for "works in the tutorial, errors on my machine." Caddy's directive set depends on which modules were selected at compile time. `caddy list-modules` lists what the current binary actually contains; when troubleshooting an "unrecognized directive," first confirm the module exists, then suspect the syntax.

## Minimal Caddyfile: Domain and File Serving

A minimal static site configuration does only three things: match the domain, set the root directory, and enable static file serving. The corresponding Caddyfile is:

```caddyfile
example.com {
    root * /var/www/example.com
    file_server
}
```

Here `*` means "match all requests"; it is a path matcher, not a wildcard domain. This combination is the complete configuration for a static site or blog: certificates are fully automatic, `root` points to the site directory, and `file_server` serves the files.

## Stuck at obtaining certificate: 80/443 and DNS

No `tls` directive is needed. As long as the Caddyfile contains a domain and ports 80/443 are publicly reachable, Caddy automatically obtains and renews certificates: it requests a certificate from Let's Encrypt or ZeroSSL (ACME), automatically completes HTTP-01 or TLS-ALPN-01 validation, and renews before expiry. When multiple site blocks are in the same Caddyfile, certificates are requested independently.

| Symptom | Cause |
|---|---|
| Stuck at `obtaining certificate` | Ports 80/443 are blocked by a firewall or cloud security group |
| Certificate was issued but the browser reports a certificate error | DNS does not point to this machine, or an intermediate CDN origin configuration is wrong |
| Certificate request fails for an internal domain | Internal domains cannot complete ACME validation; a DNS-01 challenge or self-signed certificate is required |

The `tls` directive is only needed for custom certificates (internal networks or existing certificates). Example:

```caddyfile
internal.example.com {
    tls /etc/caddy/certs/cert.pem /etc/caddy/certs/key.pem
    root * /var/www
    file_server
}
```

For local or internal use, Caddy can also issue self-signed certificates. Put `local_certs` in the global block:

```caddyfile
{
    local_certs
}
```

## Reverse Proxy: One-Line Forwarding and Multiple Backends

To expose an internal service (dashboard, API, database admin UI) under a domain, a single `reverse_proxy` line can replace a separate Nginx instance. The minimal configuration is:

```caddyfile
example.com {
    reverse_proxy localhost:8080
}
```

With multiple backends and a load-balancing policy, configure it like this. `lb_policy` can be `least_conn`, `ip_hash`, `random`, or `first`, while `health_uri` and `health_interval` perform health checks:

```caddyfile
example.com {
    reverse_proxy 10.0.0.1:8080 10.0.0.2:8080 {
        lb_policy round_robin   # 可选 least_conn / ip_hash / random / first
        health_uri /health
        health_interval 10s
    }
}
```

The reverse proxy passes through `X-Forwarded-For` and `X-Forwarded-Proto` by default, so the backend gets the real IP without extra configuration; WebSocket is also supported automatically, with no need to handle the `Upgrade` header. When the upstream uses HTTPS, use `reverse_proxy https://backend:8443`; for self-signed certificates, add `transport http { tls_insecure_skip_verify }`, for test environments only.

## Directive Order and Common Middleware

Caddy executes directives in a fixed order; relationships such as `encode` → `reverse_proxy` have built-in ordering, and the order in which you write them in the configuration does not determine which runs first. To enforce a custom order, use `route` and wrap matchers and handlers in a block:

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

The `gzip` directive has been replaced by `encode` in v2; writing `encode zstd gzip` enables both compression algorithms. The complete configuration is:

```caddyfile
example.com {
    encode zstd gzip
    root * /var/www
    file_server
}
```

Common middleware can be stacked in the same site block: security response headers, access logs, and serving precompressed static files first. The configuration below enables all three at once:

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

## After Editing the Configuration: validate, Then reload

After changing the configuration, a direct `restart` interrupts connections; `reload` is the zero-downtime approach, and `validate` can catch syntax errors before reloading so the service does not fail to start. The two commands are used as follows:

```bash
caddy validate --config /etc/caddy/Caddyfile   # 只校验，不生效
sudo systemctl reload caddy                    # 平滑重载，不断连接
```

The Caddyfile has a canonical format; running `caddy fmt` after editing aligns indentation and braces. Add `--overwrite` to write the result directly back to the file:

```bash
caddy fmt --overwrite /etc/caddy/Caddyfile
```

When troubleshooting an "unrecognized directive," first confirm the module exists, then suspect the syntax. The modules supported by the current binary can be filtered with `caddy list-modules`:

```bash
caddy list-modules | grep -i ratelimit
```

Caddy exposes a configuration API at `localhost:2019`; `caddy reload` actually POSTs the configuration to it, and in containerized deployments this path is also the entry point for dynamic configuration. The current active configuration and Prometheus metrics are viewed through two separate endpoints:

```bash
curl localhost:2019/config/          # 查看当前生效配置
curl localhost:2019/metrics          # Prometheus 指标
```

## Local Preview: file-server and reverse-proxy

Local development does not require a configuration file. `caddy file-server --browse` starts a static server with directory browsing in one line, and `caddy reverse-proxy --from :80 --to :3000` reverse-proxies to a local port in one line.

## Related Reading

- [Docker in Production: Images, Data, and Troubleshooting](/en/devops/docker): start services with compose, then hand them to Caddy for reverse proxying
- [K8s Takes Over Containers: Objects, Networking, and Troubleshooting](/en/devops/k8s): ingress and certificates for multi-replica deployments
- [Next.js 16: Routing, Caching, and Boundaries](/en/frontend/nextjs): production deployment approaches for frontend services

## References

- [Caddy Official Documentation](https://caddyserver.com/docs/)
- [Caddyfile Directive Reference](https://caddyserver.com/docs/caddyfile/directives)
- [Automatic HTTPS](https://caddyserver.com/docs/automatic-https)
- [caddy-ratelimit Plugin](https://github.com/mholt/caddy-ratelimit)