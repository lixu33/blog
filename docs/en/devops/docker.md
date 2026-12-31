---
isTimeLine: true
sticky: 4
title: "Docker in Production: Images, Data, and Troubleshooting"
description: Starting from three real-world scenarios—changing a single line of code forces a dependency reinstall, images balloon to 1.2 GB, and deleting a container wipes all data—this covers image layers and build cache, multi-stage Dockerfiles, named volumes and bind mounts, plus the troubleshooting order for instant exits, unreachable ports, and docker stop hanging for 10 seconds.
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
    content: Docker,Dockerfile,Image layering,overlay2,namespace,cgroup,Data volume,Multi-stage build
translatedFrom: 17487992d8f3c2aa
---
# Docker in Production: Images, Data, and Troubleshooting

A project that runs fine locally errors out on the server because of glibc or Node version mismatches; images that take forever to build are easily 1.2 GB, and every release `docker pull` waits several minutes; worse, as soon as the container restarts, the data written inside is gone.

## Change One Line, Reinstall for Ten Minutes: Image Layers and Caching

Every time you change a line of business code and rebuild, you have to rerun `npm ci` and wait several minutes; the problem is usually failure to take advantage of the build cache.

A Docker image is built by stacking several read-only layers, and when a container starts, only one additional writable layer is added on top. On Linux systems whose underlying filesystem is ext4 or xfs, the default `overlay2` storage driver handles reads and writes using Copy-on-Write: when a container modifies a file, the system first copies it from the lower read-only image layer to the top writable layer before making the change. When multiple images share the same base image, the lower read-only files are shared directly, saving disk space and pull traffic; the trade-off is copy overhead for frequent small writes inside the container, so performance is lower than on the host. Therefore, write-heavy applications such as databases must mount their data directories outside the container. During a Docker build, the cache is checked instruction by instruction; if the text of an instruction or the files copied in by `COPY` change, the cache for that layer and all subsequent layers is invalidated.

| Instruction | When the Cache Is Invalidated |
|---|---|
| `COPY package*.json ./` | Only when the contents of these two files change |
| `RUN npm ci` | The previous instruction is invalidated, or the command text changes |
| `COPY . .` | Any source code change |

Therefore, when ordering build steps, you should copy the dependency manifests and install dependencies first, then copy the application source code last. If you take the shortcut of running `COPY . .` at the start, even changing a single comment triggers reinstallation of all subsequent dependencies.

Keeping unrelated files out of the build context both prevents them from accidentally invalidating the cache and avoids sending huge `node_modules` or `.git` directories to the daemon and slowing down the build. Just place a `.dockerignore` in the project root:

```text
node_modules
.git
dist
*.log
```

Once these files are ready, run `docker build -t name:tag .` to build the image.

## Images Weighing 1.2 GB: A Production-Grade Dockerfile

Building directly from the full official image leaves the entire build toolchain and source code inside, easily bloating the image beyond 1.2 GB. Pulls are slow, and the toolchain and source left in the image also increase the attack surface. Separating the build environment from the runtime environment completely is accomplished with multi-stage builds:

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

Choose `FROM node:24-slim` as the base image rather than the smaller `alpine`, and there is a very practical trade-off: although `slim` is a few dozen MB larger than `alpine`, it still uses standard glibc underneath, so native modules work out of the box; `alpine` uses musl instead, and with dependencies that ship precompiled binaries, you can easily get symbol-not-found errors at runtime. This is exactly where the glibc and Node versions are fully locked down. For dependency installation, use `npm ci` instead of `npm install`; it restores the environment strictly according to `package-lock.json`, preventing accidental lock file changes during the build that would cause version mismatches between local and production.

There are several common pitfalls at runtime:
- Don't run as root: containers run as root by default, so if a container escape occurs, the impact extends directly to the host; adding `USER node` tightens permissions.
- EXPOSE does not actually map ports: `EXPOSE 3000` only declares the port in the image metadata as documentation; it does not actually map the port to the host. To expose the service externally, you must pass `-p` when running `docker run`.
- CMD is easily overridden: only the last `CMD` in a Dockerfile takes effect, and arguments placed after the image name when running a container (such as `docker run image sh`) directly override `CMD`; `ENTRYPOINT` fixes the main executable, and arguments appended at runtime are passed to it as command-line arguments.

## Delete the Container, Lose the Data: Named Volumes or Bind Mounts

The writable layer on top of a container lives and dies with the container; once the container is deleted, any business data written there is gone too. Persistent data must be kept by the host, and containers usually mount storage with `-v` at startup:

```bash
docker run -d --name app \
  -p 8080:3000 \
  -v app-data:/app/data \
  -e NODE_ENV=production \
  --restart unless-stopped \
  my-node-app
```

In practice, there are two main mounting choices, with completely different use cases:
- Named volumes (`-v app-data:/app/data`): data is managed by Docker under `/var/lib/docker/volumes/`, and the volume remains after the container is deleted (only an explicit `docker volume rm` cleans it up). You don't need to worry about host directory permissions, making it suitable for databases or production data that needs periodic backups.
- Bind mounts (`-v $(pwd)/data:/app/data`): map a specified host directory directly into the container, so code changes take effect immediately inside the container—very convenient for local development and debugging. However, in production it can run into host directory permission mismatches or SELinux label denials; on systems with SELinux enabled, you usually need to append the `:z` suffix.

## Squeezing More Out of the Image: Clean Up Leftovers and Inspect Usage

Switching to a `slim` base image plus multi-stage builds can often cut a 1.2 GB image by more than half. If you still need system tools in a Debian-based image, make sure to combine updating the package index, installing software, and cleaning the cache in a single `RUN` instruction:

```dockerfile
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
```

If you split `apt-get update` and `apt-get install` into two separate `RUN` instructions, you not only add an extra layer for nothing, but stale package indexes also remain permanently in the lower image layer and cannot be removed. For routine investigation of where an image uses space, first use `docker history <image>` to see the incremental size of each layer; to see which specific files take up space, use the `dive` tool; to get the total disk usage of all images, containers, and volumes on the host, just run `docker system df`.

## Production Troubleshooting: Immediate Exits, Unreachable Ports, and 10-Second Hangs

### First, Understand What Process a Container Actually Is

Before troubleshooting container failures, you need to discard the misconception that “a container is a lightweight virtual machine.” A container is essentially an ordinary Linux process on the host. It has no independent kernel; it relies on kernel namespaces to isolate its view and cgroups to cap resource usage.

Early Docker (before 0.9) did directly use LXC to manage containers, but it later switched to its own libcontainer, which was donated to the OCI in 2015 and evolved into today’s runc. A complete container startup chain now looks like this:

```text
docker CLI → dockerd → containerd → containerd-shim → runc → 容器进程
```

Here, runc is only responsible for starting the process according to the OCI specification and configuring isolation and limits. Once that task is complete, runc exits by itself, and containerd-shim takes over managing the container process. So “Docker is based on LXC” has long been outdated.

Namespaces control “what a process can see”: PID gives the container its own PID 1 process, NET isolates its own network interfaces, IP, ports, and routing table, and MNT manages the mount-point view. Together with UTS (hostname), IPC (inter-process communication), and USER (UID mapping), they make the process believe it exclusively owns a machine. cgroups control “how many resources a process can use”; at startup, you can directly cap memory and CPU:

```bash
docker run -d --memory 512m --memory-swap 512m --cpus 1.5 nginx
```

If `--memory-swap` is not specified, it defaults to twice the value of `--memory`. To completely disable swap, you must set both values to the same number. Under cgroup v2, these limits are managed uniformly by systemd’s `docker-<id>.scope` unit. The real-time resource usage shown by `docker stats` is read from here. Because namespaces and cgroups are native Linux kernel features, Docker Desktop on macOS and Windows actually starts a lightweight VM underneath, adding an extra layer of overhead for file mounts and network forwarding.

### Exiting Immediately After Startup: Exit Code 137 and Keeping the Process Alive

A container’s lifecycle is entirely tied to its internal PID 1 process: as soon as PID 1 exits, the container exits immediately. `docker run -d` only puts the process in the background; it does not turn a command that finishes immediately into a long-running service.

If a container exits right after startup, you cannot see it by simply running `docker ps`, because that lists only running containers. Add `-a` to check the exit code, then use the logs to locate the problem:

```bash
docker ps -a                    # 看 STATUS 里的退出码
docker logs <id>                # 前台输出，应用崩溃的堆栈在这里
docker inspect <id> --format '{{.State.ExitCode}} {{.State.OOMKilled}}'
```

Stack traces from startup errors are usually printed directly to `docker logs`. During debugging, you can also add `-f --tail 100` to keep watching the logs. If the exit code is `137`, the process received the `SIGKILL` forced-termination signal. Next, check the `docker inspect` output: if `OOMKilled` is `true`, that is almost certainly confirmation that the kernel killed it for exceeding the memory limit. Similarly, when `docker exec -it <id> sh` says the container is not running, it is because the main process exited earlier.

### The Port Is Mapped, but Connections Still Fail

When an external client cannot reach a service inside a container, the troubleshooting order is fixed. First, check whether `docker run` is missing the `-p` flag. `-p 8080:3000` follows the “host port:container port” mapping rule. If no host IP is specified, it listens on `0.0.0.0` by default; specifying `-p 127.0.0.1:8080:3000` means only the host itself can connect.

If the port mapping is correct but requests are still refused, the container application is almost certainly bound to `127.0.0.1`. The container’s loopback interface is completely isolated from the host’s, so the application must listen on `0.0.0.0` to receive traffic forwarded from the host.

### Every docker stop Waits a Painful 10 Seconds

PID 1 inside a container must not only reap zombie processes, but also handle termination signals sent by the system. Many application processes do not listen for `SIGTERM` themselves, or a shell wrapper fails to pass the signal through. In this case, when you run `docker stop`, Docker sends `SIGTERM`, gets no response, waits for the 10-second timeout, and finally sends `SIGKILL` to force the process to terminate. The symptom is that every stop hangs for the full 10 seconds, and in serious cases in-memory data does not have time to be flushed to disk.

The simplest way to avoid this is to add the `--init` flag to `docker run`, letting the lightweight tini take over as PID 1 and forward signals. For a complete solution, implement graceful shutdown handling for `SIGTERM` in your application code.

### A Few Common Minor Issues to Fix Along the Way

- `COPY` fails during build because the file cannot be found: check whether `.dockerignore` accidentally excludes it, or whether the path is not written relative to the root of the build context.
- Server disk space mysteriously runs out: it is usually dangling images and uncleaned old containers accumulating from repeated builds. Confirm with `docker system df`, then remove containers with `docker rm`, remove images with `docker rmi`, or run `docker system prune` directly to clean up unused objects.
- Garbled Chinese characters in a container or logs off by 8 hours: slim base images generally remove `tzdata` and `locale` to save space. You need to install them during the build stage and set the `TZ` environment variable.

## Related Reading

- [K8s Takes Over Containers: Objects, Networking, and Troubleshooting](/en/devops/k8s): Scheduling, service discovery, and troubleshooting after images enter the cluster
- [Caddy Goes Live: Certificates, Reverse Proxy, and Troubleshooting](/en/devops/caddy): When running a web service in a container, let Caddy handle reverse proxying and certificates
- [Spring Boot 3 Auto-Configuration Silent Failure](/en/backend/springBoot): Build and configuration loading before packaging an application into an image

## References

- [Docker Build Best Practices](https://docs.docker.com/build/building/best-practices/)
- [Dockerfile Reference](https://docs.docker.com/reference/dockerfile/)
- [overlay2 Storage Driver](https://docs.docker.com/engine/storage/drivers/overlayfs-driver)
- [docker container run Command Reference](https://docs.docker.com/reference/cli/docker/container/run/)