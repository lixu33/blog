---
isTimeLine: true
sticky: 4
title: "Docker: From Basics to Practice"
description: Explains image layer structure, how build cache invalidates instruction by instruction, the isolation boundaries provided by namespaces and cgroups, port mapping and the two ways to mount data volumes, multi-stage build slimming techniques, and the troubleshooting order for containers that exit immediately on start, ports that are unreachable, and stops that wait ten seconds before being force-killed, plus how to read common exit codes encountered in practice.
date: 2024-05-17
updated: 2026-12-30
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
    content: Docker,Dockerfile,Image layering,overlay2,namespace,cgroup,Data Volume,Multi-stage build
translatedFrom: 431cb0ba56f30c0f
---
# Docker: From Basics to Practice

The same code runs fine on the development machine, but fails to start on the server due to mismatched glibc or Node versions.

The image pushed to the registry is 1.2 GB, and every release takes minutes to pull; after a container restart, all data written inside is gone.

These three types of problems correspond respectively to how images are built, how containers run, and where data is stored.

All commands are based on Docker Engine on Linux.

## Image Layers and Build Cache

An image consists of several read-only layers stacked together; at runtime, a writable layer is added on top.

The default storage driver is `overlay2`, which takes effect when the underlying filesystem is ext4 or xfs.

Reads and writes are handled through copy-on-write: modifying a file first copies it from a lower layer to the writable layer, then modifies it.

Multiple images based on the same base image share the lower layers, saving both disk space and pull traffic.

Writing many small files inside a container is slower than on the host; applications such as databases should mount their data directories as volumes.

Build cache is invalidated instruction by instruction: if the text of an instruction or the files it `COPY`s in change, the cache for that instruction and all subsequent layers is invalidated.

| Instruction | When the cache is invalidated |
|---|---|
| `COPY package*.json ./` | Only when the contents of these two files change |
| `RUN npm ci` | The previous instruction is invalidated, or the command text changes |
| `COPY . .` | Any source code change |

So the order is: copy the dependency manifest, install dependencies, then copy the source code.

Conversely, if you run `COPY . .` before installing dependencies, changing a single line of code requires reinstalling all dependencies.

The same applies to `.dockerignore`: changes to ignored files do not trigger cache invalidation.

It also prevents `node_modules` and `.git` from being included in the build context and slowing down the upload.

```text
node_modules
.git
dist
*.log
```

Build with `docker build -t name:tag .`, using the Dockerfile in the current directory.

`docker pull` and `docker push` pull and push images, while `docker images` lists local images.

## Order of Decisions When Writing a Dockerfile

Taking a Node.js application as an example, multi-stage builds separate dependencies from runtime.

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

Use `FROM node:24-slim` as the base image; `slim` is much smaller than the default tag and still uses glibc.

Native modules do not need to be recompiled; `alpine` uses musl, so dependencies with precompiled binaries can easily fail at runtime with missing symbols.

Install dependencies with `npm ci`, which installs strictly according to `package-lock.json` and is reproducible.

`npm install` may rewrite the lock file, making the image non-reproducible.

`USER node` switches to a non-root user, avoiding running as root by default inside the container.

Otherwise, after a container escape, the impact extends to the host.

`EXPOSE 3000` is only declarative and for documentation; it does not publish ports. Use `-p` to actually expose a port externally.

`CMD` is the default command; a command appended after the image name, such as `docker run image sh`, replaces it.

`ENTRYPOINT`, by contrast, is a fixed executable, and appended content becomes arguments.

Only one `CMD` takes effect in a Dockerfile; if multiple are written, the last one overrides the previous ones.

The glibc and Node versions mentioned at the beginning are determined at this base image step.

## Volumes and Bind Mounts

`docker run` creates and starts a container. A command with ports, volumes, and environment variables looks like this:

```bash
docker run -d --name app \
  -p 8080:3000 \
  -v app-data:/app/data \
  -e NODE_ENV=production \
  --restart unless-stopped \
  my-node-app
```

There are two ways to mount data. A named volume is written as `-v app-data:/app/data`.

It is suitable for databases and persistent data that needs backup.

A bind mount is written as `-v $(pwd)/data:/app/data`, so code changes take effect immediately during development.

Named volumes are managed by Docker and stored under `/var/lib/docker/volumes/`.

Deleting a container does not delete its volumes; you must explicitly run `docker volume rm`.

Bind mounts map host directories directly and are more prone to permission and SELinux label issues.

Under SELinux, you need to add `:z`.

The data loss mentioned at the beginning happens because files are written to the writable layer and disappear once the container is deleted.

Data that needs to be preserved must be mounted in a volume.

I generally put data that needs backup, such as databases, in named volumes, and use bind mounts only for code changes during development.

## Slimming Down Images

For the 1.2 GB image mentioned at the beginning, first switch to a `slim` base image, which usually saves several hundred MB.

Multi-stage builds keep the build toolchain out of the final image.

Combine `RUN` instructions and clean package caches to reduce layers and leave no `apt` cache behind; `.dockerignore` shrinks the build context.

When installing packages in a Debian-based base image, write it as a single instruction:

```dockerfile
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
```

Writing `apt-get update` and `apt-get install` separately leaves a stale package index in the cache layer.

Use `docker history <image>` to see how much space each layer takes; to drill down to specific files, use tools such as `dive`.

Use `docker system df` to see how much space local images, containers, and volumes occupy.

## Troubleshooting: Exits on Start, Ports Unreachable, and 10-Second Stop Delays

### First, Understand That a Container Is a Process

A container is an ordinary Linux process: isolation comes from namespaces, resource limits come from cgroups, and it has no kernel of its own.

Early Docker (before 0.9) used LXC directly to manage containers, then switched to its own libcontainer implementation.

In 2015 this part was donated to OCI and evolved into runc.

The current call chain is:

```text
docker CLI → dockerd → containerd → containerd-shim → runc → 容器进程
```

runc only creates the process and configures namespaces and cgroups according to the OCI specification, then exits after creation.

The container process is supervised by the shim, so "Docker is based on LXC" is an outdated statement.

LXC was used as a container driver only in versions before 0.9.

Namespaces determine what is visible: PID manages process IDs; inside the container it sees its own process 1.

NET manages network interfaces, IP, ports, and routing tables; MNT manages mount points and filesystem views.

UTS manages hostname and domain name, IPC manages semaphores and message queues, and USER manages users and UID mapping.

cgroups determine how much can be used; at startup you can limit them like this:

```bash
docker run -d --memory 512m --memory-swap 512m --cpus 1.5 nginx
```

When `--memory-swap` is not set, it defaults to twice `--memory`; to completely disable swap, set both to the same value.

Under cgroup v2, these limits are uniformly managed by systemd's `docker-<id>.scope`.

`docker stats` shows real-time resource usage and reads from those numbers.

Namespaces and cgroups are kernel features, so it runs natively on Linux.

Docker Desktop on macOS and Windows actually runs inside a lightweight VM, adding an extra layer of overhead for file mounts and networking.

### Exits Immediately on Start

The container exits when PID 1 exits; `docker run -d` only puts the process in the background, which does not mean it stays running.

`docker ps` only shows running containers by default; when the container disappears right after starting, add `-a` to see the exit code.

`docker ps -a` lists containers (including exited ones); the number in STATUS is the exit code.

```bash
docker ps -a                    # 看 STATUS 里的退出码
docker logs <id>                # 前台输出，应用崩溃的堆栈在这里
docker inspect <id> --format '{{.State.ExitCode}} {{.State.OOMKilled}}'
```

When troubleshooting startup failures, I first check the STATUS exit code in `docker ps -a`, then look through `docker logs`.

When the main process errors out, the stack trace is in `docker logs`.

`docker logs -f --tail 100` follows logs; `-d` swallows foreground output.

Exit code `137` almost always means it received `SIGKILL`; combined with `OOMKilled=true`, it hit the memory limit.

`docker exec -it <id> sh` enters a running container; if it says not running, the container has already exited.

`docker inspect` shows the full configuration and status.

### Ports Unreachable

Without `-p`, or if the app binds to `127.0.0.1` inside the container, the port is unreachable.

`-p 8080:3000` means "host port:container port".

When the host IP is omitted, it listens on `0.0.0.0`; `-p 127.0.0.1:8080:3000` only opens it to the local machine.

If the port is open but still unreachable, first check whether the app binds to `127.0.0.1` instead of `0.0.0.0`.

The loopback address inside the container is not the same as the host's.

### Takes 10 Seconds to Stop

PID 1 in the container is responsible for reaping zombie processes and forwarding signals.

When the app itself doesn't handle `SIGTERM`, `docker stop` waits 10 seconds and then sends `SIGKILL`.

The symptom is "stopping is slow" or "data didn't get flushed to disk".

Add `--init` to let tini be PID 1, or add signal handling to the app itself.

### Other Common Symptoms

- `COPY` can't find files during build: excluded by `.dockerignore`, or the path is relative to the build context
- Disk keeps growing: dangling images and old containers pile up; `docker system df` shows the details
- Garbled Chinese / wrong timezone: slim images lack `tzdata` and locale; install them yourself and set `TZ`
- Use `docker rm` to delete containers, `docker rmi` to delete images, and `docker system prune` to clean up unused objects

## Related Reading

- [Kubernetes Getting Started Guide](/en/devops/k8s): scheduling, service discovery, and troubleshooting after images enter the cluster
- [Caddy Getting Started: Automatic HTTPS and Reverse Proxy](/en/devops/caddy): when running web services in containers, let Caddy handle reverse proxy and certificates
- [Spring Boot Auto-Configuration and Startup Process](/en/backend/springBoot): building and config loading before packaging the app into an image

## References

- [Docker build best practices](https://docs.docker.com/build/building/best-practices/)
- [Dockerfile reference](https://docs.docker.com/reference/dockerfile/)
- [overlay2 storage driver](https://docs.docker.com/engine/storage/drivers/overlayfs-driver)
- [docker container run command reference](https://docs.docker.com/reference/cli/docker/container/run/)