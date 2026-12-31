---
isTimeLine: true
title: "Spring Annotation Failure: Container and Proxy Chain"
description: Starting from the symptoms of @Transactional not rolling back and @Autowired injecting null, trace the twelve steps of refresh() to see when singletons are created, why proxies are generated after initialization, why self-invocation cannot bypass interceptors, plus the four ways declarative transactions fail and the four-step handling in DispatcherServlet.
date: 2024-06-28
updated: 2026-12-31
tags:
- Spring
- Source Code Analysis
- IoC
- AOP
categories:
- Backend Technology
- Backend
- Backend Development
head:
- - meta
  - name: keywords
    content: Spring source code,IoC container,AOP implementation,Transaction management,Spring MVC Principles,Java Frameworks,Bean lifecycle,refresh,TransactionInterceptor
translatedFrom: 90fdeab99859013d
---
# Spring Annotation Failure: Container and Proxy Chain

You put `@Transactional` on a method, but it does not roll back; an `@Autowired` field is null; and you cannot get another bean from within `@PostConstruct`. None of these symptoms lie in the annotations themselves, but in the creation order and proxy timing in the latter half of `refresh()`. Since Spring 6, the minimum requirement is JDK 17, and all `javax.*` have been replaced with `jakarta.*` (corresponding to Spring Boot 3). For older projects that mix the two namespaces, you will only get “class not found” errors rather than any hint that the configuration is wrong.

## The Twelve Steps of refresh(): Singletons Are Created Only at Step 11

`BeanFactory` is the minimal contract: it only handles getting beans by name or type and does not even cover resource loading or event publishing. `ApplicationContext` layers resource loading, event publishing, internationalization, and environment abstraction on top of it, so the container you normally use is the latter.

```java
public interface BeanFactory {
    Object getBean(String name) throws BeansException;
    <T> T getBean(String name, Class<T> requiredType) throws BeansException;
    <T> T getBean(Class<T> requiredType) throws BeansException;
}
```

The most critical difference between the two is when beans are created: `BeanFactory` is lazy and only creates a bean when it is used, whereas `ApplicationContext` creates all singletons at once when `refresh()` finishes. Slow startup and startup-time errors both come from this. It is also precisely because all singletons are created during startup that problems in configuration or dependencies get exposed before going live.

```java
public interface ApplicationContext extends EnvironmentCapable, ListableBeanFactory,
        HierarchicalBeanFactory, MessageSource, ApplicationEventPublisher, ResourcePatternResolver {
}
```

This refresh logic is defined in `AbstractApplicationContext`, not in `AnnotationConfigApplicationContext`. The latter is only responsible for registering the two classes `AnnotatedBeanDefinitionReader` and `ClassPathBeanDefinitionScanner`; the actual work is done by `refresh()` in the superclass.

```java
public void refresh() throws BeansException, IllegalStateException {
    synchronized (this.startupShutdownMonitor) {
        prepareRefresh();                                    // 1 记录启动时间、校验环境
        ConfigurableListableBeanFactory beanFactory = obtainFreshBeanFactory(); // 2 建 BeanFactory
        prepareBeanFactory(beanFactory);                     // 3 注册内置依赖
        try {
            postProcessBeanFactory(beanFactory);             // 4 子类扩展
            invokeBeanFactoryPostProcessors(beanFactory);    // 5 处理 Bean 定义（@Configuration 在此解析）
            registerBeanPostProcessors(beanFactory);         // 6 注册 BeanPostProcessor
            initMessageSource();                             // 7 国际化
            initApplicationEventMulticaster();               // 8 事件广播器
            onRefresh();                                     // 9 子类扩展（Web 容器在此建 Tomcat）
            registerListeners();                             // 10 注册监听器
            finishBeanFactoryInitialization(beanFactory);    // 11 实例化所有非懒加载单例
            finishRefresh();                                 // 12 发布 ContextRefreshedEvent
        } catch (BeansException ex) {
            destroyBeans();
            cancelRefresh(ex);
            throw ex;
        }
    }
}
```

Among the twelve steps, two determine all the anomalous behaviors you see later. At step 5, `BeanFactoryPostProcessor` has already finished modifying bean definitions (metadata) before step 6 registers `BeanPostProcessor`; at that point there are still no business bean instances. Step 11, `finishBeanFactoryInitialization`, only then starts creating objects, and `@Autowired` injection, `@PostConstruct` callbacks, and AOP proxy weaving all happen within this one call.

`ApplicationListener` listens for container events. The `ContextRefreshedEvent` published at step 12 means that all singletons are already available; when an event arrives before that point, you still cannot find business beans. The container has only three main extension points: `BeanFactoryPostProcessor` modifies metadata during the definition phase, `BeanPostProcessor` wraps objects during the instantiation phase, and `ApplicationListener` handles the final events.

The definition-phase interface has only one method: given a `ConfigurableListableBeanFactory`, you can add, remove, or modify bean definitions. The instantiation-phase interface has two callbacks that receive the bean before and after initialization, respectively, and decide whether to return a wrapped object.

```java
public interface BeanFactoryPostProcessor {
    void postProcessBeanFactory(ConfigurableListableBeanFactory beanFactory) throws BeansException;
}
```

```java
public interface BeanPostProcessor {
    @Nullable
    default Object postProcessBeforeInitialization(Object bean, String beanName) throws BeansException {
        return bean;
    }
    @Nullable
    default Object postProcessAfterInitialization(Object bean, String beanName) throws BeansException {
        return bean;
    }
}
```

A custom `BeanPostProcessor` has one cost: it itself is instantiated early. If it depends on another bean, that bean will also be created early, potentially bypassing some post-processing and causing the injected object and the object finally exposed by the container to be different.

Scanning for `@Component` starts from `ClassPathBeanDefinitionScanner`. `ClassPathScanningCandidateComponentProvider` matches `@Component` and its derived annotations, and the matching results generate `BeanDefinition` entries that are registered in the container.

`@Configuration` is handled by `ConfigurationClassPostProcessor`, which is itself a `BeanFactoryPostProcessor`, so it takes effect at step 5. `@Autowired` is handled by `AutowiredAnnotationBeanPostProcessor`; its interface declaration changed after 5.3, and `InstantiationAwareBeanPostProcessorAdapter` has been deprecated and removed in 6.0.

```java
public class AutowiredAnnotationBeanPostProcessor
        implements SmartInstantiationAwareBeanPostProcessor, MergedBeanDefinitionPostProcessor,
                   PriorityOrdered, BeanFactoryAware {

    @Override
    public PropertyValues postProcessProperties(PropertyValues pvs, Object bean, String beanName) {
        InjectionMetadata metadata = findAutowiringMetadata(beanName, bean.getClass(), pvs);
        try {
            metadata.inject(bean, beanName, pvs);
        } catch (BeanCreationException ex) {
            throw ex;
        } catch (Throwable ex) {
            throw new BeanCreationException(beanName, "Injection of autowired dependencies failed", ex);
        }
        return pvs;
    }
}
```

## A Bean from Birth to Death: The Callback Order Is Fixed

`doCreateBean` splits object creation into three stages: first `createBeanInstance` goes through the constructor or factory method, then `populateBean` performs property injection, and finally `initializeBean` runs the initialization callbacks. The return value of the third stage is the object that is ultimately placed in the container, so whether it has been proxied depends on what `initializeBean` returns.

```java
protected Object doCreateBean(String beanName, RootBeanDefinition mbd, @Nullable Object[] args) {
    BeanWrapper instanceWrapper = createBeanInstance(beanName, mbd, args);  // 构造/工厂方法
    Object bean = instanceWrapper.getWrappedInstance();
    exposeEarlyReference(beanName, bean, mbd);          // 三级缓存，解决循环依赖

    populateBean(beanName, mbd, instanceWrapper);       // 属性注入
    Object exposedObject = bean;
    exposedObject = initializeBean(beanName, exposedObject, mbd);  // 初始化回调
    return exposedObject;
}
```

The order inside `initializeBean` is fixed, and every step depends on the result of the previous one. The callbacks occur after property injection and before proxy generation, and the final object is returned only after all four steps are complete.

- `*Aware` callbacks such as `BeanNameAware` / `BeanClassLoaderAware` / `BeanFactoryAware`
- All `BeanPostProcessor.postProcessBeforeInitialization`
- `@PostConstruct` → `InitializingBean.afterPropertiesSet()` → `init-method`
- All `BeanPostProcessor.postProcessAfterInitialization` (the AOP proxy is generated at this step)

The destruction phase runs in the reverse order: `@PreDestroy`, then `DisposableBean.destroy()` and `destroy-method`.

## The Proxy Comes After Initialization: @PostConstruct Cannot Be Intercepted

A common misconception is that “the proxy is applied after instantiation and before initialization.” The actual order is determined by `AbstractAutoProxyCreator`: it implements `postProcessAfterInitialization`, so weaving does not happen until all initialization callbacks have run.

```java
public abstract class AbstractAutoProxyCreator extends ProxyProcessorSupport
        implements SmartInstantiationAwareBeanPostProcessor, BeanFactoryAware {

    @Override
    public Object postProcessAfterInitialization(@Nullable Object bean, String beanName) {
        if (bean != null) {
            Object cacheKey = getCacheKey(bean.getClass(), beanName);
            if (this.earlyProxyReferences.remove(cacheKey) != bean) {
                return wrapIfNecessary(bean, beanName, cacheKey);
            }
        }
        return bean;
    }

    protected Object wrapIfNecessary(Object bean, String beanName, Object cacheKey) {
        Object[] specificInterceptors = getAdvicesAndAdvisorsForBean(bean.getClass(), beanName, null);
        if (specificInterceptors != DO_NOT_PROXY) {
            this.advisedBeans.put(cacheKey, Boolean.TRUE);
            Object proxy = createProxy(bean.getClass(), beanName, specificInterceptors,
                    new SingletonTargetSource(bean));
            this.proxyTypes.put(cacheKey, proxy.getClass());
            return proxy;
        }
        this.advisedBeans.put(cacheKey, Boolean.FALSE);
        return bean;
    }
}
```

Therefore, methods executed inside `@PostConstruct` run on the raw object; no proxy exists yet, so self-invocation inside the method cannot be intercepted by an aspect. However, it is the proxy object that is returned to the container, and everything injected elsewhere afterwards is the proxy. The `this` inside the bean always points to the raw object.

### JDK Interface Proxy or CGLIB

`ProxyFactory.getProxy()` is ultimately delegated to the two implementations of `AopProxy`. Which one is chosen depends only on whether the target class implements an interface:

| Condition | Implementation | Limitation |
|---|---|---|
| The target class implements an interface | `JdkDynamicAopProxy` | Can only be called through the interface; inject using the interface type |
| No interface | `CglibAopProxy` | Cannot proxy final classes or final methods |

Since Spring Boot 2.x, `spring.aop.proxy-target-class` defaults to `true`, meaning CGLIB is used by default. Therefore, “inject by interface” is usually no longer necessary in Boot projects. CGLIB has been repackaged into `spring-core` (`org.springframework.cglib`), so there is no need to add an extra `cglib` dependency; explicitly adding it may instead run into an old version that is incompatible with your JDK version.

## Self-Invocation: this Bypasses the Proxy

`JdkDynamicAopProxy.invoke` first retrieves the interceptor chain for that method. If the chain is empty, it invokes the method reflectively; if it is non-empty, it runs the interceptors one by one through `ReflectiveMethodInvocation.proceed()`.

```java
List<Object> chain = this.advised.getInterceptorsAndDynamicInterceptionAdvice(method, targetClass);
if (chain.isEmpty()) {
    retVal = AopUtils.invokeJoinpointUsingReflection(target, method, argsToUse);
} else {
    invocation = new ReflectiveMethodInvocation(proxy, target, method, args, targetClass, chain);
    retVal = invocation.proceed();
}
```

This is the mechanism behind failed self-invocation: `this.method()` does not go through `proxy.invoke`, so the interceptor chain is never retrieved, and proxy-based logic such as transactions and caching is quietly skipped. There are three ways around it: inject the bean’s own proxy, use `AopContext.currentProxy()` (requires `exposeProxy=true`), or move the method into another bean.

## Declarative Transactions Also Attach to This Proxy Chain

`@EnableTransactionManagement` imports `ProxyTransactionManagementConfiguration`, which produces three things: `AnnotationTransactionAttributeSource` parses the `@Transactional` attributes on methods, and `TransactionInterceptor`, as a `MethodInterceptor`, is responsible for opening, committing, and rolling back transactions before and after invocation.

An Advisor binds the two together and becomes a candidate interceptor for `AbstractAutoProxyCreator`; methods annotated with `@Transactional` are matched by it when the proxy is created.

```java
@Bean(name = TransactionManagementConfigUtils.TRANSACTION_ADVISOR_BEAN_NAME)
@Role(BeanDefinition.ROLE_INFRASTRUCTURE)
public BeanFactoryTransactionAttributeSourceAdvisor transactionAdvisor() {
    BeanFactoryTransactionAttributeSourceAdvisor advisor = new BeanFactoryTransactionAttributeSourceAdvisor();
    advisor.setTransactionAttributeSource(transactionAttributeSource());
    advisor.setAdvice(transactionInterceptor());
    advisor.setOrder(this.enableTx.<Integer>getNumber("order"));
    return advisor;
}
```

The interception logic itself lives in `TransactionAspectSupport.invokeWithinTransaction`. It first gets the transaction attributes for the method, decides on the transaction manager, then starts the transaction and executes `invocation.proceed()`, and finally commits or rolls back based on the return value or exception.

```java
protected Object invokeWithinTransaction(Method method, @Nullable Class<?> targetClass,
        final InvocationCallback invocation) throws Throwable {
    TransactionAttributeSource tas = getTransactionAttributeSource();
    final TransactionAttribute txAttr = (tas != null ? tas.getTransactionAttribute(method, targetClass) : null);
    final PlatformTransactionManager tm = determineTransactionManager(txAttr);
    // 开启事务 → invocation.proceed() → 按返回/异常提交或回滚
}
```

The transaction interceptor and ordinary aspects go through the same proxy chain, so if the chain is not triggered, the transaction annotations have no chance to take effect no matter how complete they are. When I troubleshoot this kind of issue, I first confirm whether the call goes through the proxy, and then check the exception type; doing it in the reverse order wastes half a day on annotations and configuration.

## Four Patterns the Transaction Interceptor Cannot See

Whether the interceptor chain executes and whether the exception propagates back determine whether the transaction interceptor can work. Each of the four common patterns trips one condition: the first two are outside the proxy, and the last two do not propagate the exception back.

- Same-class internal call: does not go through the proxy, so the interceptor chain does not execute
- Method is private or final: the proxy cannot override it, and CGLIB cannot rewrite final either
- Exception is swallowed by try-catch: the interceptor does not see the exception and commits as if the method returned normally
- Checked exception is thrown: by default, only `RuntimeException` and `Error` trigger a rollback

Checked exceptions require an explicit `@Transactional(rollbackFor = Exception.class)`. Also, `propagation = REQUIRES_NEW` really opens a new connection, so watch out for connection pool exhaustion when it is called inside an existing transaction.

## Incoming Request: The Four Steps of DispatcherServlet

The Controller singleton in the container is ultimately invoked by `DispatcherServlet`. The main flow of `doDispatch` has only four steps: locate the handler, select the adapter, execute, and render.

```java
protected void doDispatch(HttpServletRequest request, HttpServletResponse response) throws Exception {
    mappedHandler = getHandler(processedRequest);              // 1 由 HandlerMapping 定位处理器
    HandlerAdapter ha = getHandlerAdapter(mappedHandler.getHandler());  // 2 选适配器
    mv = ha.handle(processedRequest, response, mappedHandler.getHandler());  // 3 执行
    processDispatchResult(processedRequest, response, mappedHandler, mv, dispatchException);  // 4 渲染
}
```

`HandlerMapping` maps URLs to handlers, and `RequestMappingHandlerMapping` handles annotation-based Controllers; `HandlerAdapter` smooths over differences in invocation styles. Argument resolution and return value handling both live in `RequestMappingHandlerAdapter`, delegated respectively to `HandlerMethodArgumentResolver` and `HandlerMethodReturnValueHandler`.

`ViewResolver` only participates when a view name is returned; `@ResponseBody` goes through `HttpMessageConverter` and bypasses view resolution. Before step 4, the three callbacks of `HandlerInterceptor` are also executed: `preHandle`, `postHandle`, and `afterCompletion`; exceptions ultimately land in `HandlerExceptionResolver`, where `@ControllerAdvice`'s `@ExceptionHandler` is invoked in this stage.

## Related Reading

- [Spring Boot 3 Auto-Configuration Silent Failure](/en/backend/springBoot): how auto-configuration and the startup flow are built on top of the container
- [Calling .so with JNA: long, Memory, and Callbacks](/en/backend/jna): choosing between JNI and JNA when you need to call native libraries
- [Redis Slowdown: Single Thread, Encoding, and Master Switchover](/en/backend/redis): the data structures behind Spring's cache abstraction
- [Netty: one thread handles hundreds of connections](/en/backend/netty): how the Reactor model is implemented in Netty