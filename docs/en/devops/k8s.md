---
isTimeLine: true
title: Kubernetes Beginner's Guide
description: "Starting from the situation of manually moving containers from Compose: which actions controllers take over, the relationship between Deployment and ReplicaSet/Pod, the division of responsibilities among control plane components, why external addresses stay pending in local clusters, the four Service exposure types and in-cluster DNS resolution, the limitation that Secret objects are only encoded and not encrypted, and the troubleshooting order and common roll"
date: 2024-05-20
updated: 2026-12-30
tags:
- Kubernetes
- Container Orchestration
- DevOps
categories:
- DevOps Operations
- Kubernetes
head:
- - meta
  - name: keywords
    content: Kubernetes,k8s,Container orchestration,Deployment,Service,ConfigMap,Secret,Pod Troubleshooting
translatedFrom: 3625c80f64239cb1
---
# Kubernetes Beginner's Guide

Running services with Compose on a few machines means that if one machine goes down, you have to manually move its containers to another.

When traffic grows, you also have to log in to a machine and edit the Nginx upstream to add the new backend.

In Kubernetes, controllers automate these actions.

The trade-off is that you first have to accept its object model and break the habit of logging in to a machine to inspect processes.

## Which Actions Are Handed to Controllers

The official documentation no longer uses the term master; it now refers to the control plane and worker nodes.

kube-apiserver is the only read/write entry point. It validates requests and writes them to etcd.

etcd stores all cluster state, and only the apiserver accesses it directly.

kube-scheduler selects a node for each new Pod.

`kube-controller-manager` runs various controllers. The node, endpoint, and replica controllers are all packaged into this one process, so there is no need to deploy them separately.

Each node runs kubelet, kube-proxy, and a container runtime.

kubelet starts containers according to the PodSpec and reports status, while kube-proxy maintains the forwarding rules for Services.

The actual container runtime is something like containerd.

An object specifies the desired state. Controllers continuously bring the actual state back to the desired state. This process is called reconciliation.

This is declarative: you do not issue a "start" command; controllers handle the rest.

A highly available deployment needs at least 3 control-plane nodes. etcd uses Raft, and writes require a majority to be alive.

Scheduling only considers requests, not actual usage.

If a Pod does not specify `resources.requests`, the scheduler treats it as 0, which can lead to oversubscription and node OOM.

## Objects Are Connected Through Templates and Labels

A Pod is the smallest deployment unit and the smallest scheduling unit. Containers in the same Pod share a network namespace.

A Pod can contain one or more containers. They communicate with each other using `localhost`, but their lifecycles are tied together.

Pods are generally not created directly; they are managed by higher-level objects such as Deployments.

A Deployment manages replica count and rolling updates and is the first choice for stateless applications.

Below a Deployment is a ReplicaSet, so a Deployment, a ReplicaSet, and a Pod form a three-level nesting.

To change the image, change the Deployment's Pod template.

If you modify a Pod directly, the ReplicaSet recreates it according to the template.

A StatefulSet provides ordered replicas with stable network identities. Use it for stateful scenarios such as databases.

A DaemonSet runs one copy on every node. Log collection and network plugins are often deployed this way.

A `Job` runs to completion, and a `CronJob` is scheduled according to a cron expression.

Ingress provides Layer 7 routing, distributing traffic by domain name or path, provided that an Ingress Controller is installed.

Namespaces provide logical isolation and quota boundaries, but they do not isolate the network. You need NetworkPolicy to control that.

ConfigMaps and Secrets hold configuration and sensitive data. Secrets are encoded only by default.

A Service provides a fixed access entry point for a group of Pods. It associates with them through a label selector and does not remember IP addresses.

When a Pod is recreated, its IP changes, but the Service's cluster IP stays the same.

## Why Does a Local Cluster's EXTERNAL-IP Stay Pending?

minikube is the fastest way to start a single-machine cluster, provided that Docker or another driver is installed.

```bash
minikube start --cpus=4 --memory=8g --driver=docker
kubectl get nodes
kubectl cluster-info
```

`kubectl` must be installed separately. minikube writes the context into `~/.kube/config`.

Use `kubectl config use-context minikube` to switch clusters.

For a Service with `type: LoadBalancer` in minikube, `EXTERNAL-IP` remains `<pending>` forever.

minikube has no cloud provider load balancer, so nobody allocates that address.

Either run `minikube tunnel` in another terminal, or use `minikube service <name>` to open it directly.

The same applies to kind clusters: you need to install an implementation such as MetalLB.

If a Pod is stuck in `ContainerCreating`, first check the CNI: kubelet is not responsible for container networking.

IP allocation and cross-node connectivity are handled by the CNI plugin. Calico, Cilium, and Flannel are all examples.

If the cluster has no CNI installed, Pods remain `Pending` or `ContainerCreating`.

## Rolling Updates with a Deployment

In the Deployment template, specify three replicas and a `readinessProbe`.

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

`kubectl set image deployment/web web=nginx:1.28` can also trigger an update.

It modifies the live object, and the next `apply` will overwrite it with the old image from the file.

I prefer to edit the file and then run `apply` instead of using set image for speed.

The two probes have different roles.

When `readinessProbe` fails, the Pod is only removed from the Service backends, so traffic stops coming in while the container continues running.

When `livenessProbe` fails, the container is restarted.

If the probe path depends on an external service, liveness can easily cause repeated restarts.

It is common practice to specify only `memory` in `limits` and omit `cpu`.

Exceeding the memory limit causes the container to be killed (`OOMKilled`). Exceeding the CPU limit only throttles it; it does not kill the process.

## How a Service Sends Traffic to Pods

There are four Service types. ClusterIP is the default and is used for in-cluster access.

NodePort opens a high port on every node, with a default range of 30000-32767.

LoadBalancer relies on a cloud provider to allocate an external IP. Self-hosted clusters need MetalLB.

ExternalName maps only a DNS record to an external domain.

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

`port` is the Service's own port, and `targetPort` is the container port.

A mismatch between `targetPort` and the port the container actually listens on is the number one reason traffic cannot get through.

If traffic cannot get through, first check whether backends are selected:

```bash
kubectl get endpoints web      # ENDPOINTS 为空说明 selector 没匹配上 Pod
kubectl get pods --show-labels
```

A Service has no configurable strategies such as "round robin" or "least connections".

In iptables mode, kube-proxy forwards traffic randomly by probability.

Only IPVS mode supports scheduling algorithms such as `rr` and `lc`, and you must explicitly specify them in the kube-proxy configuration.

`sessionAffinity: ClientIP` only provides session affinity, making the same client land on the same Pod.

It is not a load-balancing strategy; its default value is `None`.

In-cluster access uses DNS: `web`, `web.default`, and `web.default.svc.cluster.local`.

The three forms become progressively more explicit, and cross-namespace access must include the namespace name.

I first run get endpoints, and if it is empty, I go back and check the selector and targetPort.

`kubectl expose` can also generate a Service directly.

It only includes inferred `port`/`targetPort` values, and you still have to maintain the YAML yourself afterward.

The `Endpoints` object has been marked deprecated since 1.33 and is replaced by `EndpointSlice`.

`kubectl get endpoints` can still read the aggregated results at present, but the write side should use EndpointSlice.

## Config Changed, but Values in the Pod Didn't Change

ConfigMaps and Secrets can be mounted as environment variables or as files.

```bash
kubectl create configmap app-config --from-file=config.yaml
kubectl create secret generic db-secret --from-literal=password='...'
```

Values injected as environment variables do not update when the ConfigMap changes; they take effect only after the Pod is restarted.

Volume mounts sync within tens of seconds to a few minutes, depending on the kubelet sync period.

However, the application must reread the file itself; otherwise it will still read the old value.

When troubleshooting this kind of issue, I first confirm how the values are injected, because the two methods behave differently.

By default, Secrets are only base64-encoded, not encrypted.

Anyone with read access to etcd who can run `kubectl get secret -o yaml` can recover the plaintext.

In production, enable etcd encryption at rest or integrate an external KMS.

The `data` field of a Secret requires base64; write plaintext in `stringData`.

When submitted, kube-apiserver converts it to base64 for storage.

## hostPath Data Stays Only on That Node

Storage has three layers: the PV holds the actual data, the PVC makes the request, and the Pod mounts it.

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

Manually creating a PV and using `hostPath` is only suitable for single-node testing.

If the Pod moves to another node, it cannot see the original data, and there is no replica protection.

In production, use a StorageClass for dynamic provisioning so the underlying volume is created automatically after the PVC is declared.

`ReadWriteOnce` means "read-write by a single node," not "read-write by a single Pod."

Multiple Pods on the same node can mount it at the same time.

## Troubleshooting Order by Symptom

| Symptom | Check First |
|---|---|
| Pod `Pending` | Events in `kubectl describe pod`: insufficient resources, taints, affinity |
| `ImagePullBackOff` | Whether the image name and tag exist; configure `imagePullSecrets` for private registries |
| `CrashLoopBackOff` | Run `kubectl logs <pod> --previous` to view logs from the previous crash |
| `Running` but no traffic | Whether `kubectl get endpoints` is empty, whether probes pass |
| Service unreachable | selector, `targetPort`, NetworkPolicy |
| Node `NotReady` | `kubectl describe node`, then check kubelet and runtime status on the node |

`kubectl describe node` outputs node status and a resource summary of each Pod, not logs.

For node logs, use `journalctl -u kubelet` on the node, or integrate centralized log collection.

Common debugging actions:

```bash
kubectl get events --sort-by=.lastTimestamp
kubectl logs -f deploy/web --tail=50
kubectl exec -it <pod> -- sh
kubectl port-forward svc/web 8080:80
```

If `kubectl exec` cannot get in, use `kubectl debug` to start an ephemeral container attached to the target Pod's namespaces.

Minimal images without a shell can only be inspected this way.

## Related Reading

- [Docker from Basics to Practice](/en/devops/docker): image layers, build and runtime parameters
- [Getting Started with Caddy: Automatic HTTPS and Reverse Proxy](/en/devops/caddy): TLS and forwarding at the cluster ingress
- [Redis Principles and High Availability Solutions](/en/backend/redis): caching and rate limiting in the cluster

## References

- [Kubernetes Components and Architecture](https://kubernetes.io/docs/concepts/architecture/)
- [Service and Networking](https://kubernetes.io/docs/concepts/services-networking/service/)
- [Secrets](https://kubernetes.io/docs/concepts/configuration/secret/)
- [Application Troubleshooting](https://kubernetes.io/docs/tasks/debug/debug-application/)