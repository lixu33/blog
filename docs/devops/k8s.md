---
isTimeLine: true
title: Kubernetes 入门指南
description: 从 compose 手工搬容器的处境讲起：控制器接管哪些动作、Deployment 与 ReplicaSet/Pod 的关系、控制平面各组件的分工、本地集群里外部地址为何一直待分配、Service 的四种暴露方式与集群内域名解析、密钥对象只做编码不加密的限制，以及容器卡在等待调度或反复重启时的排查顺序和常用回滚命令。
date: 2024-05-20
updated: 2026-12-30
tags:
- Kubernetes
- 容器编排
- DevOps
categories:
- DevOps 运维
- Kubernetes
head:
- - meta
  - name: keywords
    content: Kubernetes, k8s, 容器编排, Deployment, Service, ConfigMap, Secret, Pod 排查
---

# Kubernetes 入门指南

几台机器上用 compose 跑服务，某台宕机，得人工把容器搬到另一台。

流量涨了，还得登机器改 Nginx upstream，把新后端加进去。

这些动作在 Kubernetes 里交给控制器自动完成。

代价是要先接受它的一套对象模型，改掉「登机器上看进程」的习惯。

## 哪些动作交给控制器

官方文档早已不用 master 这组称呼，现在叫控制平面（control plane）和工作节点。

kube-apiserver 是唯一的读写入口，校验请求后写进 etcd。

etcd 保存全部集群状态，只有 apiserver 直接访问它。

kube-scheduler 给新 Pod 选节点。

`kube-controller-manager` 跑各类控制器，节点、端点、副本控制器都打包在这一个进程里，不用单独部署。

每个节点上跑 kubelet、kube-proxy 和容器运行时。

kubelet 按 PodSpec 拉起容器并上报状态，kube-proxy 维护 Service 的转发规则。

实际跑容器的是 containerd 这类运行时。

对象里写的是期望状态，控制器持续把实际状态拉回期望状态，这个过程叫 reconcile。

这就是声明式：不用下发「启动」命令，剩下的交给控制器。

高可用部署至少要 3 个控制平面节点，etcd 用 Raft，多数派存活才能写入。

调度只看 requests，不看实际用量。

Pod 没写 `resources.requests` 时调度器按 0 计算，会超卖到节点 OOM。

## 对象靠模板和标签串起来

Pod 是最小部署单元，也是最小调度单位，同 Pod 内容器共享网络命名空间。

一个 Pod 里可以有一个或多个容器，容器之间用 `localhost` 互访，但生命周期绑在一起。

Pod 一般不直接创建，交给 Deployment 这类上层对象管。

Deployment 管副本数和滚动更新，无状态应用首选。

Deployment 底下还有一层 ReplicaSet，加上 Pod 是三层嵌套。

改镜像要改 Deployment 的 Pod 模板。

直接改 Pod 会被 ReplicaSet 按模板重建回去。

StatefulSet 给的是有序、带稳定网络标识的副本，数据库这类有状态场景用它。

DaemonSet 在每个节点各跑一份，日志采集和网络插件常这么部署。

`Job` 跑完即止，`CronJob` 按 cron 表达式调度。

Ingress 做七层路由，按域名或路径分发，前提是装了 Ingress Controller。

Namespace 划逻辑隔离和配额边界，不隔离网络，要 NetworkPolicy 才管得住。

ConfigMap 和 Secret 放配置与敏感数据，Secret 默认只做编码。

Service 为一组 Pod 提供固定访问入口，靠 label selector 关联，不记 IP。

Pod 重建后 IP 会变，Service 的集群 IP 不变。

## 本地集群的 EXTERNAL-IP 为什么一直 pending

minikube 单机起集群最快，前提是装好 Docker 或其它驱动。

```bash
minikube start --cpus=4 --memory=8g --driver=docker
kubectl get nodes
kubectl cluster-info
```

`kubectl` 要单独装，minikube 会把 context 写进 `~/.kube/config`。

切集群用 `kubectl config use-context minikube`。

minikube 里 `type: LoadBalancer` 的 Service，`EXTERNAL-IP` 会一直是 `<pending>`。

minikube 里没有云厂商的负载均衡器，这个地址没人分配。

要么另开一个终端跑 `minikube tunnel`，要么用 `minikube service <name>` 直接打开。

kind 集群同理，需要装 MetalLB 之类的实现。

Pod 卡在 `ContainerCreating`，先看 CNI：kubelet 不负责容器网络。

IP 分配和跨节点连通由 CNI 插件做，Calico、Cilium、Flannel 都算。

集群没装 CNI 时，Pod 会一直 `Pending` 或 `ContainerCreating`。

## 用 Deployment 滚动更新

Deployment 模板里写三个副本，带一个 `readinessProbe`。

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 3
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
    spec:
      containers:
      - name: web
        image: nginx:1.27
        ports:
        - containerPort: 80
        resources:
          requests:
            cpu: 100m
            memory: 128Mi
        limits:
          memory: 256Mi
        readinessProbe:
          httpGet:
            path: /
            port: 80
          initialDelaySeconds: 3
```

```bash
kubectl apply -f web.yaml
kubectl rollout status deployment/web
kubectl rollout history deployment/web
kubectl rollout undo deployment/web                 # 回上一版
kubectl rollout undo deployment/web --to-revision=2 # 回指定版本
```

`kubectl set image deployment/web web=nginx:1.28` 也能触发更新。

它改的是线上对象，下次 `apply` 会把文件里的旧镜像盖回去。

我会改文件再 `apply`，不用 set image 图快。

两个探针的分工不一样。

`readinessProbe` 失败只是把 Pod 从 Service 后端摘掉，流量不再进来，容器继续运行。

`livenessProbe` 失败会重启容器。

探针路径依赖外部服务时，liveness 容易引发反复重启。

`limits` 只写 `memory` 不写 `cpu` 是常见做法。

内存超限被杀（`OOMKilled`），CPU 超限只是被限流，不会杀进程。

## Service 怎么把流量送进 Pod

Service 有四种类型，默认是 ClusterIP，集群内访问用它。

NodePort 在每个节点开一个高位端口，范围默认 30000-32767。

LoadBalancer 靠云厂商分配外部 IP，自建集群要有 MetalLB。

ExternalName 只映射一条 DNS 记录，指到外部域名。

```yaml
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: web
  ports:
  - port: 80
    targetPort: 80
```

`port` 是 Service 自己的端口，`targetPort` 是容器端口。

`targetPort` 和容器实际监听端口不一致，是访问不通的头号原因。

访问不通，第一步看后端有没有被选中：

```bash
kubectl get endpoints web      # ENDPOINTS 为空说明 selector 没匹配上 Pod
kubectl get pods --show-labels
```

Service 没有「轮询」「最小连接数」这类可配策略。

kube-proxy 在 iptables 模式下按概率随机转发。

IPVS 模式才支持 `rr`、`lc` 这类调度算法，还得在 kube-proxy 配置里显式指定。

`sessionAffinity: ClientIP` 只做会话保持，让同一客户端落到同一个 Pod。

它不是负载均衡策略，默认值是 `None`。

集群内访问用 DNS：`web`、`web.default`、`web.default.svc.cluster.local`。

三种写法依次更明确，跨命名空间必须带命名空间名。

我会先 get endpoints，空的话再回头查 selector 和 targetPort。

`kubectl expose` 也能直接生成 Service。

它只带上 `port`/`targetPort` 的推断结果，后续还得自己维护 YAML。

`Endpoints` 对象从 1.33 起标记废弃，由 `EndpointSlice` 取代。

`kubectl get endpoints` 目前仍能读到汇总结果，写入侧则应该用 EndpointSlice。

## 改了配置，Pod 里的值没变

ConfigMap 和 Secret 都能挂成环境变量，也能挂成文件。

```bash
kubectl create configmap app-config --from-file=config.yaml
kubectl create secret generic db-secret --from-literal=password='...'
```

环境变量方式注入的值不会跟着 ConfigMap 更新，只有重启 Pod 才生效。

卷挂载会在几十秒到几分钟内同步，受 kubelet 同步周期影响。

但应用要自己重新读文件，不然读到的还是旧值。

我排这类问题先确认注入方式，两种方式的行为不一样。

Secret 默认只是 base64 编码，不是加密。

有 etcd 读权限、能 `kubectl get secret -o yaml` 的人，都能还原明文。

生产环境要开 etcd 静态加密，或接外部 KMS。

Secret 的 `data` 字段要求 base64，明文写在 `stringData` 里。

提交时 kube-apiserver 会把它转成 base64 存储。

## hostPath 的数据只留在那台节点上

存储分三层：PV 存实际数据，PVC 提申请，Pod 挂载。

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: data
spec:
  accessModes:
  - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
```

手动建 PV 再用 `hostPath` 只适合单节点测试。

Pod 换到别的节点就看不到原来的数据，也没有任何副本保护。

生产用 StorageClass 做动态供给，PVC 声明后自动创建底层卷。

`ReadWriteOnce` 指的是「单节点读写」，不是「单 Pod 读写」。

同一节点上多个 Pod 可以同时挂。

## 按现象排的排查顺序

| 现象 | 先看什么 |
|---|---|
| Pod `Pending` | `kubectl describe pod` 的 Events：资源不足、污点、亲和性 |
| `ImagePullBackOff` | 镜像名与 tag 是否存在；私有仓库要配 `imagePullSecrets` |
| `CrashLoopBackOff` | `kubectl logs <pod> --previous` 看上次崩溃的日志 |
| `Running` 但没流量 | `kubectl get endpoints` 是否为空，探针是否通过 |
| Service 访问不通 | selector、`targetPort`、NetworkPolicy |
| 节点 `NotReady` | `kubectl describe node`，再看节点上 kubelet 与运行时状态 |

`kubectl describe node` 输出的是节点状态和各 Pod 的资源汇总，不是日志。

节点日志要用 `journalctl -u kubelet` 在节点上查，或接入统一的日志采集。

常用调试动作：

```bash
kubectl get events --sort-by=.lastTimestamp
kubectl logs -f deploy/web --tail=50
kubectl exec -it <pod> -- sh
kubectl port-forward svc/web 8080:80
```

`kubectl exec` 进不去时，用 `kubectl debug` 起一个临时容器挂到目标 Pod 的命名空间里。

没有 shell 的极简镜像只能这样查。

## 相关阅读

- [Docker 生产落地笔记：镜像瘦身、数据持久化与线上排障](/devops/docker)：镜像分层、构建与运行参数
- [Caddy 入门：自动 HTTPS 与反向代理](/devops/caddy)：集群入口的 TLS 与转发
- [Redis 原理与高可用方案](/backend/redis)：集群里的缓存与限流方案

## 参考

- [Kubernetes 组件与架构](https://kubernetes.io/docs/concepts/architecture/)
- [Service 与网络](https://kubernetes.io/docs/concepts/services-networking/service/)
- [Secret 说明](https://kubernetes.io/docs/concepts/configuration/secret/)
- [应用故障排查](https://kubernetes.io/docs/tasks/debug/debug-application/)
