---
isTimeLine: true
title: K8s 接管容器：对象、网络与排障
description: 从三台机器手工搬容器、改 Nginx upstream 的现场出发，串起控制平面与 reconcile 循环、Deployment 与 Pod 的模板关系、Service 的四种暴露方式与 iptables 随机转发、配置注入的两种更新行为、hostPath 的单节点限制，以及按现象排序的排查顺序。
date: 2024-05-20
updated: 2026-12-31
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

# K8s 接管容器：对象、网络与排障

三台机器上用 compose 跑着服务，某台宕机后，得人工把容器搬到另一台；流量涨了，还得登机器改 Nginx upstream，把新后端加进去。这些动作在 Kubernetes 里由控制器持续完成，代价是要先接受它的一套对象模型，改掉「登机器上看进程」的习惯。

## 宕机搬容器：控制器接管之后

官方文档早已不用 master 这组称呼，现在叫控制平面（control plane）和工作节点。控制平面的读写都经过 kube-apiserver，它校验请求后写进 etcd，而 etcd 保存全部集群状态，只有 apiserver 直接访问它；kube-scheduler 负责给新 Pod 选节点，`kube-controller-manager` 把节点、端点、副本这几类控制器打包在一个进程里，不用单独部署。

每个节点上跑 kubelet、kube-proxy 和容器运行时：kubelet 按 PodSpec 拉起容器并上报状态，kube-proxy 维护 Service 的转发规则，真正跑容器的则是 containerd 这类运行时。对象里写的是期望状态，控制器持续把实际状态拉回期望状态，这个过程叫 reconcile，声明式就是不用下发「启动」命令，剩下的交给控制器。

这套机制把故障转移变成循环里的常规动作，但高可用部署至少要 3 个控制平面节点，etcd 用 Raft，只有多数派存活才能写入。调度器的判断则只看 requests，不看实际用量，Pod 没写 `resources.requests` 时按 0 计算，节点就可能被超卖到 OOM。

## 改 Pod 会被重建：模板与标签

Pod 是最小部署单元，也是最小调度单位，同 Pod 内容器共享网络命名空间，彼此用 `localhost` 互访，但生命周期绑在一起。因此 Pod 一般不直接创建，交给 Deployment 这类上层对象管理，无状态应用用 Deployment 管副本数和滚动更新，它下面还有一层 ReplicaSet，加上 Pod 是三层嵌套。

改镜像要改 Deployment 的 Pod 模板，直接改 Pod 会被 ReplicaSet 按模板重建回去。有状态数据库用 StatefulSet 拿有序、带稳定网络标识的副本，日志采集和网络插件用 DaemonSet 保证每个节点各跑一份，`Job` 跑完即止，`CronJob` 按 cron 表达式调度；Ingress 做七层路由，按域名或路径分发，前提是装了 Ingress Controller。

Namespace 划的是逻辑隔离和配额边界，不隔离网络，要 NetworkPolicy 才管得住。ConfigMap 和 Secret 放配置与敏感数据，Secret 默认只做编码；Service 为一组 Pod 提供固定访问入口，靠 label selector 关联而不记 IP，所以 Pod 重建后 IP 会变，Service 的集群 IP 不变。

## EXTERNAL-IP 一直 pending：本地集群

minikube 单机起集群最快，前提是装好 Docker 或其它驱动；`kubectl` 要单独装，minikube 会把 context 写进 `~/.kube/config`，切集群用 `kubectl config use-context minikube`。

```bash
minikube start --cpus=4 --memory=8g --driver=docker
kubectl get nodes
kubectl cluster-info
```

minikube 里 `type: LoadBalancer` 的 Service，`EXTERNAL-IP` 会一直是 `<pending>`。minikube 里没有云厂商的负载均衡器，这个地址没人分配，要么另开一个终端跑 `minikube tunnel`，要么用 `minikube service <name>` 直接打开；kind 集群同理，需要装 MetalLB 之类的实现。

Pod 卡在 `ContainerCreating`，先看 CNI，kubelet 不负责容器网络。IP 分配和跨节点连通由 CNI 插件做，Calico、Cilium、Flannel 都算，集群没装 CNI 时，Pod 会一直 `Pending` 或 `ContainerCreating`。

## 滚动更新：三副本与两个探针

Deployment 模板里写三个副本，带一个 `readinessProbe`。下面这份 YAML 就是完整模板，端口、资源限制和探针都在里面：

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

`kubectl set image deployment/web web=nginx:1.28` 也能触发更新。它改的是线上对象，下次 `apply` 会把文件里的旧镜像盖回去；改文件再 `apply`，YAML 和线上才对得上。

两个探针的分工不一样：`readinessProbe` 失败只是把 Pod 从 Service 后端摘掉，流量不再进来，容器继续运行；`livenessProbe` 失败会重启容器，探针路径依赖外部服务时，liveness 容易引发反复重启。`limits` 只写 `memory` 不写 `cpu` 是常见做法：内存超限会被杀（`OOMKilled`），CPU 超限只是被限流，不会杀进程。

## 端口不通：先查 endpoints

Service 有四种类型，默认是 ClusterIP，集群内访问用它；NodePort 在每个节点开一个高位端口，范围默认 30000-32767；LoadBalancer 靠云厂商分配外部 IP，自建集群要有 MetalLB；ExternalName 只映射一条 DNS 记录，指到外部域名。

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

`port` 是 Service 自己的端口，`targetPort` 是容器端口。`targetPort` 和容器实际监听端口不一致，是访问不通的头号原因，所以访问不通时第一步看后端有没有被选中：`kubectl get endpoints web` 的 ENDPOINTS 为空说明 selector 没匹配上 Pod，再 `kubectl get pods --show-labels` 对标签：

```bash
kubectl get endpoints web      # ENDPOINTS 为空说明 selector 没匹配上 Pod
kubectl get pods --show-labels
```

Service 没有「轮询」「最小连接数」这类可配策略：kube-proxy 在 iptables 模式下按概率随机转发，IPVS 模式才支持 `rr`、`lc` 这类调度算法，还得在 kube-proxy 配置里显式指定。`sessionAffinity: ClientIP` 只做会话保持，让同一客户端落到同一个 Pod，它不是负载均衡策略，默认值是 `None`。

集群内访问用 DNS：`web`、`web.default`、`web.default.svc.cluster.local`，三种写法依次更明确，跨命名空间必须带命名空间名。`kubectl expose` 也能直接生成 Service，但它只带上 `port`/`targetPort` 的推断结果，后续还得自己维护 YAML；`Endpoints` 对象从 1.33 起标记废弃，由 `EndpointSlice` 取代，`kubectl get endpoints` 目前仍能读到汇总结果，写入侧则应该用 EndpointSlice。

## 改了 ConfigMap：Pod 里还是旧值

ConfigMap 和 Secret 都能挂成环境变量，也能挂成文件。创建方式如下：

```bash
kubectl create configmap app-config --from-file=config.yaml
kubectl create secret generic db-secret --from-literal=password='...'
```

环境变量方式注入的值不会跟着 ConfigMap 更新，只有重启 Pod 才生效；卷挂载会在几十秒到几分钟内同步，受 kubelet 同步周期影响，但应用要自己重新读文件，不然读到的还是旧值。排这类问题先确认注入方式，两种方式的行为不一样。

Secret 默认只是 base64 编码，不是加密：有 etcd 读权限、能 `kubectl get secret -o yaml` 的人，都能还原明文，生产环境要开 etcd 静态加密，或接外部 KMS。Secret 的 `data` 字段要求 base64，明文写在 `stringData` 里，提交时 kube-apiserver 会把它转成 base64 存储。

## hostPath 的数据只留在单节点

存储分三层：PV 存实际数据，PVC 提申请，Pod 挂载。下面这段声明申请 1Gi 的 `ReadWriteOnce` 卷：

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

手动建 PV 再用 `hostPath` 只适合单节点测试：Pod 换到别的节点就看不到原来的数据，也没有任何副本保护。生产用 StorageClass 做动态供给，PVC 声明后自动创建底层卷；`ReadWriteOnce` 指的是「单节点读写」，不是「单 Pod 读写」，同一节点上多个 Pod 可以同时挂。

## 按现象排：六种状态先查什么

| 现象 | 先看什么 |
|---|---|
| Pod `Pending` | `kubectl describe pod` 的 Events：资源不足、污点、亲和性 |
| `ImagePullBackOff` | 镜像名与 tag 是否存在；私有仓库要配 `imagePullSecrets` |
| `CrashLoopBackOff` | `kubectl logs <pod> --previous` 看上次崩溃的日志 |
| `Running` 但没流量 | `kubectl get endpoints` 是否为空，探针是否通过 |
| Service 访问不通 | selector、`targetPort`、NetworkPolicy |
| 节点 `NotReady` | `kubectl describe node`，再看节点上 kubelet 与运行时状态 |

`kubectl describe node` 输出的是节点状态和各 Pod 的资源汇总，不是日志；节点日志要用 `journalctl -u kubelet` 在节点上查，或接入统一的日志采集。

常用调试动作：

```bash
kubectl get events --sort-by=.lastTimestamp
kubectl logs -f deploy/web --tail=50
kubectl exec -it <pod> -- sh
kubectl port-forward svc/web 8080:80
```

`kubectl exec` 进不去时，用 `kubectl debug` 起一个临时容器挂到目标 Pod 的命名空间里。没有 shell 的极简镜像只能这样查。

## 相关阅读

- [Docker 上线：镜像、数据与排障](/devops/docker)：镜像分层、构建与运行参数
- [Caddy 上线：证书、反代与排错](/devops/caddy)：集群入口的 TLS 与转发
- [Redis 变慢：单线程、编码与切主](/backend/redis)：集群里的缓存与限流方案

## 参考

- [Kubernetes 组件与架构](https://kubernetes.io/docs/concepts/architecture/)
- [Service 与网络](https://kubernetes.io/docs/concepts/services-networking/service/)
- [Secret 说明](https://kubernetes.io/docs/concepts/configuration/secret/)
- [应用故障排查](https://kubernetes.io/docs/tasks/debug/debug-application/)
