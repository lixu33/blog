---
isTimeLine: true
title: Spring Container, AOP, and Declarative Transactions Implementation
description: Walk through Spring container startup across the twelve steps of refresh(), explaining the callback order of a Bean from instantiation to destruction, why AOP proxies are generated only after initialization, the Advisor structure behind declarative transactions and the conditions under which they fail, and the chain by which DispatcherServlet handles a request.
date: 2024-06-28
updated: 2026-12-30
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
    content: Spring Source Code,IoC container,AOP implementation,Transaction Management,SpringMVC Principles,Java framework,Bean lifecycle,refresh,TransactionInterceptor
translatedFrom: 129e87b97cc41b5a
---
# Spring Container, AOP, and Declarative Transactions Implementation

The most common category of problem in a project is an annotation that just doesn't take effect.

`@Transactional` is marked but nothing rolls back; `@Autowired` fields are null.

The former is mostly because the call didn't go through a proxy.

The latter means the bean hasn't been processed by the post-processor yet.

If you can't get other beans inside `@PostConstruct`, that's a dependency ordering problem.

All of these symptoms land in the second half of `refresh()`.

Walking through the singleton creation order lets you tell whether what the container holds is a Bean definition, a raw object, or a proxy.

One more prerequisite: Spring 6 requires JDK 17.

`javax.*` is entirely replaced by `jakarta.*` (corresponding to Spring Boot 3).

In older projects that mix the two namespaces, the error you get is "class not found" — it won't tell you it's a configuration error.

## At which step of refresh() are singletons created

`BeanFactory` is the minimal contract and is only responsible for getting beans:

```java
public interface BeanFactory {
    Object getBean(String name) throws BeansException;
    <T> T getBean(String name, Class<T> requiredType) throws BeansException;
    <T> T getBean(Class<T> requiredType) throws BeansException;
}
```

`ApplicationContext` layers resource loading, event publishing, internationalization, and environment abstraction on top of it:

```java
public interface ApplicationContext extends EnvironmentCapable, ListableBeanFactory,
        HierarchicalBeanFactory, MessageSource, ApplicationEventPublisher, ResourcePatternResolver {
}
```

The difference is that `BeanFactory` is lazy.

`ApplicationContext` creates all singletons when `refresh()` finishes.

Slow startup and errors thrown right at startup both come from this.

This code lives in `AbstractApplicationContext`, not in `AnnotationConfigApplicationContext`.

The latter is only responsible for registering two classes:

- `AnnotatedBeanDefinitionReader`
- `ClassPathBeanDefinitionScanner`

The refresh logic is handled by the parent class:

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

Two critical orderings:

- Step 5 comes before step 6. `BeanFactoryPostProcessor` modifies Bean definitions (metadata); at this point no business Bean instances exist yet.
- Objects only start being created at step 11. All `@Autowired` injection, `@PostConstruct` callbacks, and AOP proxy weaving happen within this one call.

`ApplicationListener` listens for container events.

`ContextRefreshedEvent` is emitted at step 12, when all singletons are available.

There are three extension points:

- `BeanFactoryPostProcessor`
- `BeanPostProcessor`
- `ApplicationListener`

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

Be careful when writing a custom `BeanPostProcessor`: it gets instantiated early itself.

If it depends on other beans, those beans are also created early, which may bypass some post-processing.

Scanning for `@Component` starts with `ClassPathBeanDefinitionScanner`.

`ClassPathScanningCandidateComponentProvider` matches by `@Component` and its derived annotations.

The matching results produce a `BeanDefinition`, which gets registered into the container.

`@Configuration` is handled by `ConfigurationClassPostProcessor`.

It is itself a `BeanFactoryPostProcessor`, so it takes effect at step 5.

`@Autowired` is handled by `AutowiredAnnotationBeanPostProcessor`.

Its declaration changed after 5.3.

`InstantiationAwareBeanPostProcessorAdapter` is deprecated.

This adapter was removed in 6.0:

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

## Callback order from bean instantiation to destruction

`doCreateBean` splits object creation into three parts:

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

The order inside `initializeBean` is fixed:

1. `*Aware` callbacks such as `BeanNameAware` / `BeanClassLoaderAware` / `BeanFactoryAware`
2. All `BeanPostProcessor.postProcessBeforeInitialization`
3. `@PostConstruct` → `InitializingBean.afterPropertiesSet()` → `init-method`
4. All `BeanPostProcessor.postProcessAfterInitialization` (the AOP proxy is generated here)

On destruction, `@PreDestroy` runs first.

Then `DisposableBean.destroy()` and `destroy-method`.

## Why the proxy is generated only after initialization

A common misconception is that "the proxy is wrapped on right after instantiation, before initialization."

The actual order is determined by `AbstractAutoProxyCreator`.

It implements `postProcessAfterInitialization`:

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

Two conclusions follow:

- The method executed inside `@PostConstruct` runs on the raw object; no proxy exists yet, so self-invocation inside the method can never be intercepted by an aspect.
- What's returned to the container is the proxy object, so everything injected elsewhere afterward is the proxy; but `this` inside the bean always points to the raw object.

### JDK dynamic proxy vs. CGLIB

`ProxyFactory.getProxy()` ultimately delegates to the two implementations of `AopProxy`:

| Condition | Implementation | Restriction |
|---|---|---|
| Target class implements interfaces | `JdkDynamicAopProxy` | Can only be called through the interface; inject by interface type |
| No interfaces | `CglibAopProxy` | Cannot proxy final classes or final methods |

Since Spring Boot 2.x, `spring.aop.proxy-target-class` defaults to `true`.

In other words, CGLIB is used unconditionally.

So "inject by interface" is usually no longer necessary in Boot projects.

CGLIB has been repackaged into `spring-core` (`org.springframework.cglib`).

No extra `cglib` dependency is needed.

Adding it explicitly may instead run into an old version that's incompatible with your JDK.

## Why self-invocation can't get past the proxy

`JdkDynamicAopProxy.invoke` retrieves the interceptor chain for that method.

If the chain is empty, it invokes via reflection directly.

If not, it goes through `ReflectiveMethodInvocation.proceed()`:

```java
List<Object> chain = this.advised.getInterceptorsAndDynamicInterceptionAdvice(method, targetClass);
if (chain.isEmpty()) {
    retVal = AopUtils.invokeJoinpointUsingReflection(target, method, argsToUse);
} else {
    invocation = new ReflectiveMethodInvocation(proxy, target, method, args, targetClass, chain);
    retVal = invocation.proceed();
}
```

That's the mechanism behind self-invocation failing to work.

`this.method()` doesn't go through `proxy.invoke`, so the chain is never retrieved at all.

There are three ways around it:

- Inject the proxy of itself
- Use `AopContext.currentProxy()` (requires `exposeProxy=true`)
- Split the method out into another bean

## Declarative transactions hang off this same proxy chain

`@EnableTransactionManagement` imports `ProxyTransactionManagementConfiguration`.

It produces three things:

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

- `AnnotationTransactionAttributeSource` parses the `@Transactional` attributes on the method
- `TransactionInterceptor` is a `MethodInterceptor`, responsible for starting, committing, and rolling back around the call
- The Advisor binds the two together, becoming a candidate interceptor for `AbstractAutoProxyCreator`

The interception logic itself lives in `TransactionAspectSupport.invokeWithinTransaction`:

```java
protected Object invokeWithinTransaction(Method method, @Nullable Class<?> targetClass,
        final InvocationCallback invocation) throws Throwable {
    TransactionAttributeSource tas = getTransactionAttributeSource();
    final TransactionAttribute txAttr = (tas != null ? tas.getTransactionAttribute(method, targetClass) : null);
    final PlatformTransactionManager tm = determineTransactionManager(txAttr);
    // 开启事务 → invocation.proceed() → 按返回/异常提交或回滚
}
```

The transaction interceptor and ordinary aspects travel the same proxy chain.

When I troubleshoot this kind of problem, I first confirm whether the call went through the proxy, then check the exception type.

If the chain isn't triggered, the transaction annotation can be as complete as it wants — it never gets a chance to execute.

## Which coding patterns make the transaction interceptor miss

Whether the interceptor chain executes and whether exceptions propagate back determine the following four scenarios:

- Same-class internal calls: the proxy is bypassed, so the interceptor chain does not execute
- Methods that are private or final: the proxy cannot override them, and CGLIB cannot override final methods either
- Exceptions swallowed by try-catch: the interceptor sees no exception and commits as if the method returned normally
- Checked exceptions thrown: by default, rollback only happens for `RuntimeException` and `Error`

Checked exceptions require an explicit `@Transactional(rollbackFor = Exception.class)`.

Also, `propagation = REQUIRES_NEW` actually opens a new connection.

When calling within an existing transaction, watch out for connection pool exhaustion.

## After a request reaches DispatcherServlet

The main flow of `DispatcherServlet.doDispatch` has only four steps:

```java
protected void doDispatch(HttpServletRequest request, HttpServletResponse response) throws Exception {
    mappedHandler = getHandler(processedRequest);              // 1 由 HandlerMapping 定位处理器
    HandlerAdapter ha = getHandlerAdapter(mappedHandler.getHandler());  // 2 选适配器
    mv = ha.handle(processedRequest, response, mappedHandler.getHandler());  // 3 执行
    processDispatchResult(processedRequest, response, mappedHandler, mv, dispatchException);  // 4 渲染
}
```

`HandlerMapping` maps the URL to a handler.

`RequestMappingHandlerMapping` handles annotation-based controllers.

`HandlerAdapter` smooths over differences in invocation styles.

Argument resolution and return value handling both happen in `RequestMappingHandlerAdapter`.

The two are handled by `HandlerMethodArgumentResolver` and `HandlerMethodReturnValueHandler` respectively.

`ViewResolver` only participates when a view name is returned.

`@ResponseBody` goes through `HttpMessageConverter` and does not go through view resolution.

Before step 4, three `HandlerInterceptor` callbacks are also executed:

- `preHandle`
- `postHandle`
- `afterCompletion`

Exceptions ultimately land on `HandlerExceptionResolver`.

The `@ExceptionHandler` of `@ControllerAdvice` is invoked at this stage.

## Related Reading

- [Spring Boot auto-configuration and startup flow](/en/backend/springBoot): how auto-configuration and the startup flow are built on top of the container
- [JNA: Calling native libraries from Java](/en/backend/jna): choosing between JNI and JNA when you need to call native libraries
- [Redis principles and high-availability solutions](/en/backend/redis): the data structures behind Spring's cache abstraction
- [Netty's event loop, Pipeline, and zero-copy](/en/backend/netty): how the Reactor model is implemented in Netty