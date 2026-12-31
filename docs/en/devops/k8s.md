---
isTimeLine: true
title: "K8s Takes Over Containers: Objects, Networking, and Troubleshooting"
description: Starting from the scene of manually moving containers across three machines and editing Nginx upstreams, it ties together the control plane and reconcile loop, the template relationship between Deployment and Pod, Service's four exposure methods and iptables random forwarding, the two update behaviors of configuration injection, hostPath's single-node limitation, and a troubleshooting order sorted by symptom.
date: 2024-05-20
updated: 2026-12-31
tags:
- Kubernetes
- Container orchestration
- DevOps
categories:
- DevOps Operations
- Kubernetes
head:
- - meta
  - name: keywords
    content: Kubernetes,k8s,Container orchestration,Deployment,Service,ConfigMap,Secret,Pod Troubleshooting
translatedFrom: 5b6db500bae68357
---
# K8s Takes Over Containers: Objects, Networking, and Troubleshooting

Three machines run services with compose; when one goes down, containers must be manually moved to another machine; when traffic grows, you have to log in and edit Nginx upstream to add new backends. In Kubernetes, these actions are continuously performed by controllers, at the cost of first accepting its object model and dropping the habit of "logging in to inspect processes."

## Moving Containers After a Crash: After Controllers Take Over

Official documentation no longer uses the master terminology; it now says control plane and worker nodes. All reads and writes to the control plane go through kube-apiserver, which validates requests and writes them to etcd. etcd stores the entire cluster state, and only apiserver accesses it directly; kube-scheduler selects nodes for new Pods, while `kube-controller-manager` packages the node, endpoint, and replica controllers into one process, so they do not need to be deployed separately.

Each node runs kubelet, kube-proxy, and a container runtime: kubelet starts containers according to the PodSpec and reports status, kube-proxy maintains Service forwarding rules, and the runtime that actually runs containers is something like containerd. Objects describe the desired state, and controllers continuously bring the actual state back to the desired state. This process is called reconcile. Declarative means you do not issue "start" commands; you leave the rest to the controllers.

This mechanism turns failover into a routine action in the loop, but a highly available deployment requires at least 3 control plane nodes. etcd uses Raft, and writes are possible only when a majority is alive. The scheduler, meanwhile, looks only at requests, not actual usage. If a Pod does not specify `resources.requests`, it is counted as 0, and nodes can be oversold to the point of OOM.

## Editing a Pod Gets It Recreated: Templates and Labels

A Pod is the smallest deployment unit and the smallest scheduling unit. Containers in the same Pod share the network namespace and can reach each other via `localhost`, but their lifecycles are bound together. Therefore, Pods are generally not created directly; they are managed by upper-level objects such as Deployment. Stateless applications use Deployment to manage replica count and rolling updates. Beneath it is another layer, ReplicaSet; with Pod included, that is three nested layers.

To change the image, change the Deployment's Pod template. If you edit the Pod directly, ReplicaSet will recreate it from the template. Stateful databases use StatefulSet to get ordered replicas with stable network identities; log collection and network plugins use DaemonSet to ensure one runs on each node; `Job` runs to completion; `CronJob` is scheduled by a cron expression; Ingress performs Layer 7 routing, distributing by domain or path, provided an Ingress Controller is installed.

Namespace defines logical isolation and quota boundaries, not network isolation; NetworkPolicy is required for that. ConfigMap and Secret hold configuration and sensitive data, and Secret is only encoded by default. Service provides a fixed access entry for a group of Pods and associates them through a label selector rather than remembering IPs, so after a Pod is recreated its IP changes, while the Service's cluster IP does not.

## EXTERNAL-IP Stays pending: Local Cluster

minikube is the fastest way to start a single-machine cluster, provided Docker or another driver is installed; `kubectl` must be installed separately, and minikube writes the context into `~/.kube/config`. Switch clusters with `kubectl config use-context minikube`.

```bash
minikube start --cpus=4 --memory=8g --driver=docker
kubectl get nodes
kubectl cluster-info
```

For a Service of `type: LoadBalancer` in minikube, `EXTERNAL-IP` remains `<pending>`. minikube has no cloud provider load balancer, so nobody assigns that address. Either run `minikube tunnel` in another terminal, or use `minikube service <name>` to open it directly; the same applies to kind clusters, which need an implementation such as MetalLB.

If a Pod is stuck in `ContainerCreating`, check CNI first; kubelet is not responsible for container networking. IP allocation and cross-node connectivity are handled by CNI plugins, including Calico, Cilium, and Flannel. If the cluster has no CNI installed, Pods remain `Pending` or `ContainerCreating`.

## Rolling Update: Three Replicas and Two Probes

Write three replicas in the Deployment template, with a `readinessProbe`. The YAML below is the complete template, with ports, resource limits, and probes all included:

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

`kubectl set image deployment/web web=nginx:1.28` can also trigger an update. It modifies the live object; the next `apply` will overwrite it with the old image from the file. Edit the file and then `apply` so that YAML and the live state match.

The two probes have different roles: when `readinessProbe` fails, the Pod is only removed from the Service backends, so traffic no longer arrives, while the container keeps running; when `livenessProbe` fails, the container is restarted. If the probe path depends on an external service, liveness easily causes repeated restarts. Setting only `memory` and not `cpu` in `limits` is a common practice: exceeding memory gets the container killed (`OOMKilled`), while exceeding CPU only causes throttling and does not kill the process.

## Ports Not Reachable: Check endpoints First

Service has four types. The default is ClusterIP, used for in-cluster access; NodePort opens a high port on each node, with the default range 30000-32767; LoadBalancer relies on the cloud provider to assign an external IP, and self-hosted clusters need MetalLB; ExternalName only maps a DNS record to an external domain.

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

`port` is the Service's own port, and `targetPort` is the container port. A mismatch between `targetPort` and the port the container actually listens on is the number one cause of unreachable access, so the first step when access fails is to check whether backends have been selected: if ENDPOINTS is empty in `kubectl get endpoints web`, the selector did not match any Pod; then compare labels with `kubectl get pods --show-labels`:

```bash
kubectl get endpoints web      # ENDPOINTS 为空说明 selector 没匹配上 Pod
kubectl get pods --show-labels
```

Service has no configurable policies such as "round robin" or "least connections": in iptables mode, kube-proxy forwards randomly by probability; only IPVS mode supports scheduling algorithms such as `rr` and `lc`, and they must be explicitly specified in the kube-proxy configuration. `sessionAffinity: ClientIP` only provides session affinity, making the same client land on the same Pod; it is not a load-balancing policy, and its default value is `None`.

Use DNS for in-cluster access: `web`, `web.default`, and `web.default.svc.cluster.local` are increasingly explicit in that order; cross-namespace access must include the namespace name. `kubectl expose` can also generate a Service directly, but it only includes inferred `port`/`targetPort` values, and you still have to maintain the YAML yourself afterward. The `Endpoints` object has been marked deprecated since 1.33 and is replaced by `EndpointSlice`; `kubectl get endpoints` can still read the aggregated result for now, but writes should use EndpointSlice.

## ConfigMap Changed: Pod Still Has the Old Value

ConfigMap and Secret can both be mounted as environment variables or as files. They can be created as follows:

```bash
kubectl create configmap app-config --from-file=config.yaml
kubectl create secret generic db-secret --from-literal=password='...'
```

Values injected as environment variables do not update with the ConfigMap; they take effect only after the Pod is restarted. Volume mounts synchronize within tens of seconds to a few minutes, depending on the kubelet sync period, but the application must reread the file itself; otherwise it still reads the old value. When troubleshooting this kind of issue, first confirm the injection method, because the two methods behave differently.

Secret is only base64-encoded by default, not encrypted: anyone with etcd read permission who can run `kubectl get secret -o yaml` can recover the plaintext. Production environments should enable etcd encryption at rest or connect an external KMS. The `data` field of Secret requires base64; write plaintext in `stringData`, and kube-apiserver converts it to base64 for storage on submission.

## hostPath data stays on a single node only

Storage has three layers: PVs hold the actual data, PVCs make requests, and Pods mount them. The declaration below requests a 1Gi `ReadWriteOnce` volume:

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

Creating a PV manually and using `hostPath` is only suitable for single-node testing: if the Pod moves to another node, it can't see the original data, and there's no replica protection at all. In production, use a StorageClass for dynamic provisioning, so that the underlying volume is created automatically after the PVC is declared; `ReadWriteOnce` means "read-write by a single node," not "read-write by a single Pod" — multiple Pods on the same node can mount it at the same time.

## Troubleshooting by symptom: what to check first for six states

| Symptom | What to check first |
|---|---|
| Pod `Pending` | Events in `kubectl describe pod`: insufficient resources, taints, affinity |
| `ImagePullBackOff` | Whether the image name and tag exist; private registries need `imagePullSecrets` |
| `CrashLoopBackOff` | `kubectl logs <pod> --previous` to see the logs from the last crash |
| `Running` but no traffic | Whether `kubectl get endpoints` is empty, and whether the probes pass |
| Service unreachable | selector, `targetPort`, NetworkPolicy |
| Node `NotReady` | `kubectl describe node`, then check kubelet and the container runtime status on the node |

`kubectl describe node` outputs the node status and a resource summary of each Pod, not logs; node logs must be checked on the node with `journalctl -u kubelet`, or collected through unified log collection.

Common debugging commands:

```bash
kubectl get events --sort-by=.lastTimestamp
kubectl logs -f deploy/web --tail=50
kubectl exec -it <pod> -- sh
kubectl port-forward svc/web 8080:80
```

When you can't get in with `kubectl exec`, use `kubectl debug` to start an ephemeral container attached to the target Pod's namespace. That's the only way to inspect minimal images that have no shell.

## Related reading

- [Docker in Production: Images, Data, and Troubleshooting](/en/devops/docker): image layers, build and runtime parameters
- [Caddy Goes Live: Certificates, Reverse Proxy, and Troubleshooting](/en/devops/caddy): TLS and forwarding at the cluster entry point
- [Redis Slowdown: Single Thread, Encoding, and Master Switchover](/en/backend/redis): caching and rate limiting in the cluster

## References

- [Kubernetes components and architecture](https://kubernetes.io/docs/concepts/architecture/)
- [Service and networking](https://kubernetes.io/docs/concepts/services-networking/service/)
- [Secrets](https://kubernetes.io/docs/concepts/configuration/secret/)
- [Application troubleshooting](https://kubernetes.io/docs/tasks/debug/debug-application/)