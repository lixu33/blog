---
isTimeLine: true
sticky: 4
title: "Docker in Production Notes: Image Slimming, Data Persistence, and Live Troubleshooting"
description: Starting from three real-world problems — reinstalling dependencies for a one-line code change, images ballooning to 1.2 GB, and losing all data when a container is deleted — this covers image layers and build cache, multi-stage Dockerfiles, named volumes vs. bind mounts, and the troubleshooting order for containers exiting immediately, unreachable ports, and docker stop hanging for 10 seconds.
date: 2024-05-17
updated: 2026-12-31
tags:
- Docker
- DevOps
- Microservices
categories:
- DevOps Operations
- Containerization technology
head:
- - meta
  - name: keywords
    content: Docker,Dockerfile,Image layering,overlay2,namespace,cgroup,Data Volume,Multi-stage builds
translatedFrom: f8b2dd355043f769
---
# Docker in Production Notes: Image Slimming, Data Persistence, and Live Troubleshooting

A project that runs perfectly locally can immediately fail on the server due to inconsistent glibc or Node versions; an image that finally gets built often weighs 1.2 GB, making every release wait several minutes for `docker pull`; and worse still, when the container restarts, all data written inside it is gone.

## Change One Line of Code and Reinstall Dependencies for Ten Minutes: Understanding Layers and Build Cache

If every one-line change to business code and rebuild forces you to rerun `npm ci` and wait several minutes, the problem is most likely poor use of the build cache.

Docker images are made up of several read-only layers stacked together; when a container starts, only an additional writable layer is added on top. On Linux systems whose underlying filesystem is ext4 or xfs, the default `overlay2` storage driver handles reads and writes through copy-on-write (CoW): when a container modifies a file, the system first copies it from the lower read-only image layer to the top writable layer before applying the change. When multiple images share the same base image, the underlying read-only files are shared directly, saving both disk space and pull traffic; the trade-off is that frequent writes to small files inside the container incur copy overhead and perform worse than on the host, so high-frequency write applications such as databases must have their data directories mounted out. During packaging, Docker checks the cache instruction by instruction; as soon as the text of an instruction or the files copied in by `COPY` change, the cache for that layer and all subsequent layers is invalidated.

| Instruction | When the cache is invalidated |
|---|---|
| `COPY package*.json ./` | Only when the contents of these two files change |
| `RUN npm ci` | The previous instruction is invalidated, or the command text changes |
| `COPY . .` | Any source code change |

Therefore, when arranging build steps, copy the dependency manifest and install dependencies first, then copy the application source code at the end. If you take the easy route and start with `COPY . .`, even changing a single comment will trigger a full reinstall of all dependencies afterward.

Keeping unrelated files out of the build context prevents them from accidentally invalidating the cache and also avoids sending a huge `node_modules` or `.git` to the daemon and slowing down the build. Place a `.dockerignore` file in the project root:

```text
node_modules
.git
dist
*.log
```

Once these files are ready, run `docker build -t name:tag .` to build the image.

## Images Ballooning to 1.2 GB: Writing a Production-Ready Dockerfile

If you package directly on top of the full official image, the build toolchain and source code all remain inside, making it easy for the image to balloon past 1.2 GB. Pulls become slow, and the toolchain and source code left in the image also expand the attack surface. Completely separating the build environment from the runtime environment relies on multi-stage builds:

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

Choose `FROM node:24-slim` as the base image rather than the smaller `alpine`, because there is a very practical trade-off: although `slim` is a few dozen MB larger than the full image, it still uses standard glibc underneath, so native modules work out of the box; `alpine` switches to musl, and when a dependency ships precompiled binaries, it is very easy to hit missing-symbol errors at runtime. This step is exactly where glibc and Node versions are firmly locked down. For dependency installation, prefer `npm ci` over `npm install`; it restores the environment strictly according to `package-lock.json`, preventing accidental rewrites of the lock file during the build that would cause version mismatches between local and production.

There are also several runtime pitfalls to watch out for:
- Do not run processes as root: containers default to the root identity, and if a container escape occurs, the impact can directly extend to the host; adding `USER node` tightens permissions.
- EXPOSE does not actually map ports: `EXPOSE 3000` only declares a port in the image metadata as documentation; it does not actually map the port to the host. To expose a service externally, you must pass the `-p` parameter to `docker run`.
- CMD is easily overridden: only the last `CMD` in a Dockerfile takes effect, and arguments placed after the image name when running a container (such as `docker run image sh`) directly override `CMD`; `ENTRYPOINT`, by contrast, is used to fix the main program, and parameters appended at runtime are only passed to it as command-line arguments.

## Delete the Container and All Data Is Gone: Named Volumes vs. Bind Mounts

The writable layer at the top of a container lives and dies with the container; once the container is deleted, any business data written inside it is gone as well. Persistent data must be kept by the host, and when starting a container you typically use `-v` to mount storage into it:

```bash
docker run -d --name app \
  -p 8080:3000 \
  -v app-data:/app/data \
  -e NODE_ENV=production \
  --restart unless-stopped \
  my-node-app
```

In practice, there are two main mounting choices, and their use cases are completely different:
- Named volumes (`-v app-data:/app/data`): data is managed uniformly by Docker under `/var/lib/docker/volumes/`, and the volume remains when the container is deleted (it is only removed by explicitly running `docker volume rm`). You do not need to worry about host directory permissions, making this suitable for databases or production data that needs regular backups.
- Bind mounts (`-v $(pwd)/data:/app/data`): directly maps a specified host directory into the container, so changes to code take effect immediately inside the container, which is very convenient for local development and debugging. In production, however, it easily runs into inconsistent host directory permissions or SELinux label blocking; on systems with SELinux enabled, you usually need to append the `:z` suffix at the end.

## Squeezing More Out of the Image: Cleaning Up Leftovers and Investigating Disk Usage

Switching to a `slim` base image and using multi-stage builds often cuts a 1.2 GB image down by more than half. If you still need to install system tools in a Debian-based image, be sure to combine updating the package index, installing software, and cleaning the cache in a single `RUN` instruction:

```dockerfile
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
```

If you split `apt-get update` and `apt-get install` into two separate `RUN` instructions, you not only add an unnecessary layer, but the stale package index also remains permanently in the lower layer and cannot be deleted. For routine investigation of where an image is using space, first use `docker history <image>` to see the incremental size of each layer; to see which specific files are taking up space, you can use the `dive` tool. To count the total disk usage of all images, containers, and volumes on the machine, simply run `docker system df`.

## Production Troubleshooting Handbook: Immediate Exits, Unreachable Ports, and stop Hanging for 10 Seconds

### First, Clarify What a Container Process Actually Is

Before troubleshooting container failures, you need to discard the misconception that “a container is a lightweight virtual machine.” A container is essentially an ordinary Linux process on the host, with no separate kernel; it merely uses kernel namespaces to isolate its view and cgroups to cap resource usage.

Early Docker (before 0.9) did directly use LXC to manage containers, but it later switched to its in-house libcontainer, which was donated to the OCI in 2015 and evolved into today's runc. A complete container startup chain today looks like this:

```text
docker CLI → dockerd → containerd → containerd-shim → runc → 容器进程
```

Here, runc is only responsible for starting the process according to the OCI specification and setting up isolation and limits; once that task is done, it exits itself. The container process is subsequently managed by containerd-shim, so “Docker is based on LXC” has long been outdated.

Namespaces control “what a process can see”: PID gives the container its own PID 1, NET isolates network interfaces, IP addresses, ports, and routing tables, and MNT manages the mount point view; together with UTS (hostname), IPC (inter-process communication), and USER (UID mapping), they make the process believe it has a machine to itself. Cgroups control “how much resource a process can use”; at startup you can directly impose hard limits on memory and CPU:

```bash
docker run -d --memory 512m --memory-swap 512m --cpus 1.5 nginx
```

If `--memory-swap` is not specified, it defaults to twice `--memory`; to completely disable swap, you must set both values to the same number. Under cgroup v2, these limits are uniformly managed by systemd's `docker-<id>.scope` unit, and the real-time resource usage shown by `docker stats` is read from there. Because namespaces and cgroups are native Linux kernel features, running Docker Desktop on macOS and Windows actually starts a lightweight VM under the hood, adding an extra layer of overhead to file mounts and network forwarding.

### Exits Immediately After Startup (Exit Code 137 and Process Keep-Alive)

A container's lifecycle is completely tied to its internal PID 1 process; as soon as PID 1 exits, the container exits immediately. `docker run -d` only puts the process in the background; it does not turn a command that finishes and exits into a long-running service.

When a container exits right after startup, running `docker ps` directly won't show it (it only lists running containers). You need to add `-a` to check the exit code, then use the logs to locate the cause:

```bash
docker ps -a                    # 看 STATUS 里的退出码
docker logs <id>                # 前台输出，应用崩溃的堆栈在这里
docker inspect <id> --format '{{.State.ExitCode}} {{.State.OOMKilled}}'
```

Stack traces from startup errors are usually printed directly in `docker logs`; when debugging, you can also add `-f --tail 100` to keep watching the logs. If the exit code is `137`, the process received the `SIGKILL` forced termination signal. Then check the `docker inspect` output: if `OOMKilled` is `true`, it is basically confirmed that the kernel killed it because memory exceeded the limit. Likewise, when `docker exec -it <id> sh` says the container is not running, it is because the main process has already exited.

### The Port Is Mapped, but It's Still Unreachable

When a service inside the container cannot be reached from outside, the troubleshooting order is pretty fixed: first check whether `docker run` is missing the `-p` option. `-p 8080:3000` follows the “host port:container port” mapping rule; without a host IP, it listens on `0.0.0.0` by default, whereas `-p 127.0.0.1:8080:3000` allows connections only from the host itself.

If the port mapping is confirmed correct but requests are still refused, nine times out of ten the application inside the container is bound to `127.0.0.1`. The container's loopback interface is completely isolated from the host's, so the application must listen on `0.0.0.0` to receive traffic forwarded in from the host.

### Every docker stop Waits a Painful 10 Seconds

PID 1 inside the container is responsible not only for reaping zombie processes but also for handling exit signals sent by the system. Many application processes do not listen for `SIGTERM` themselves, or the signal is not passed through after being wrapped by a shell. In that case, when you run `docker stop`, Docker sends `SIGTERM` and gets no response, so it can only wait for the 10-second timeout and finally send `SIGKILL` to force-kill the process. The symptom is that every stop stalls for the full 10 seconds, and in severe cases data in memory does not have time to be flushed to disk.

To avoid this problem, the easiest approach is to add the `--init` option to `docker run`, letting the lightweight tini take over as PID 1 and forward signals. For a thorough fix, add proper `SIGTERM` graceful-shutdown handling in your application code.

### A Few Common Minor Issues You Can Fix Along the Way

- Build fails with `COPY` reporting file not found: check whether it was accidentally excluded by `.dockerignore`, or whether the path was not written relative to the build context root.
- Server disk mysteriously fills up: most likely dangling images left by repeated builds and uncleaned old containers are piling up. After confirming with `docker system df`, use `docker rm` to delete containers and `docker rmi` to delete images, or just run `docker system prune` to clean up unused objects.
- Garbled Chinese characters in the container or log timestamps off by 8 hours: minimal base images commonly remove `tzdata` and `locale` to save space. You need to install them during the build stage and set the `TZ` environment variable.

## Related Reading

- [Kubernetes Getting Started Guide](/en/devops/k8s): scheduling, service discovery, and troubleshooting after images enter the cluster
- [Caddy Getting Started: Automatic HTTPS and Reverse Proxy](/en/devops/caddy): when running web services in containers, let it handle reverse proxying and certificates
- [Spring Boot Auto-Configuration and Startup Flow](/en/backend/springBoot): build and configuration loading before packaging the application into an image

## References

- [Docker Build Best Practices](https://docs.docker.com/build/building/best-practices/)
- [Dockerfile Reference](https://docs.docker.com/reference/dockerfile/)
- [overlay2 Storage Driver](https://docs.docker.com/engine/storage/drivers/overlayfs-driver)
- [docker container run Command Reference](https://docs.docker.com/reference/cli/docker/container/run/)