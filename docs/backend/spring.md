---
isTimeLine: true
title: Spring 注解失效：容器与代理链
description: 从 @Transactional 不回滚、@Autowired 注入为 null 的症状出发，沿 refresh() 十二步看单例何时创建、代理为何晚于初始化生成、自调用为何绕不过拦截器，以及声明式事务的四类失效写法与 DispatcherServlet 的四步处理。
date: 2024-06-28
updated: 2026-12-31
tags:
- Spring
- 源码分析
- IoC
- AOP
categories:
- 后端技术
- Backend
- 后端开发
head:
- - meta
  - name: keywords
    content: Spring源码,IoC容器,AOP实现,事务管理,SpringMVC原理,Java框架,Bean生命周期,refresh,TransactionInterceptor
---

# Spring 注解失效：容器与代理链

`@Transactional` 标上去却不回滚，`@Autowired` 注入的字段是 null，`@PostConstruct` 里想拿别的 Bean 也拿不到。这些症状都不在注解本身，而在 `refresh()` 后半段的创建顺序和代理时机；Spring 6 起最低要求 JDK 17，`javax.*` 全部换成 `jakarta.*`（Spring Boot 3 对应），老项目混用两套命名空间时只会报「类找不到」，不会提示配置错了。

## refresh() 十二步：单例第 11 步才建

`BeanFactory` 是最小契约，只负责按名字或类型取 Bean，连资源加载和事件发布都不管；`ApplicationContext` 在它之上叠了资源加载、事件发布、国际化和环境抽象，所以日常拿到的容器都是后者。

```java
public interface BeanFactory {
    Object getBean(String name) throws BeansException;
    <T> T getBean(String name, Class<T> requiredType) throws BeansException;
    <T> T getBean(Class<T> requiredType) throws BeansException;
}
```

两者最关键的差别在创建时机：`BeanFactory` 是懒加载的，用到哪个才造哪个，`ApplicationContext` 则在 `refresh()` 结束时把所有单例一次建完。启动慢、启动即报错都来自这一点，也正因为全部单例都在启动阶段落地，配置或依赖里的问题会在上线前暴露。

```java
public interface ApplicationContext extends EnvironmentCapable, ListableBeanFactory,
        HierarchicalBeanFactory, MessageSource, ApplicationEventPublisher, ResourcePatternResolver {
}
```

这段刷新逻辑定义在 `AbstractApplicationContext`，不在 `AnnotationConfigApplicationContext`；后者只负责注册 `AnnotatedBeanDefinitionReader` 和 `ClassPathBeanDefinitionScanner` 两个类，真正干活的是父类里的 `refresh()`。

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

十二步里有两个顺序决定了后面所有异常现象：第 5 步的 `BeanFactoryPostProcessor` 在注册 `BeanPostProcessor` 的第 6 步之前就改完了 Bean 定义（元数据），此时还没有任何业务 Bean 实例；第 11 步的 `finishBeanFactoryInitialization` 才开始造对象，`@Autowired` 注入、`@PostConstruct` 回调和 AOP 代理织入都发生在这一次调用里。

`ApplicationListener` 监听的是容器事件，第 12 步发出的 `ContextRefreshedEvent` 意味着所有单例已经可用，在此之前收到事件也找不到业务 Bean。容器对外的主要扩展点就三个：`BeanFactoryPostProcessor` 在定义阶段改元数据，`BeanPostProcessor` 在实例阶段包对象，`ApplicationListener` 负责收尾事件。

定义阶段的接口只有一个方法，拿到 `ConfigurableListableBeanFactory` 就能增删改 Bean 定义；实例阶段的接口有两个回调，分别在初始化前后拿到 Bean，并决定要不要返回包装后的对象。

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

自定义 `BeanPostProcessor` 有一个代价：它本身会被提前实例化。若它依赖别的 Bean，那个 Bean 也会跟着提前创建，可能绕过某些后处理，表现为注入进来的对象和容器最终暴露的不是同一个。

`@Component` 的扫描从 `ClassPathBeanDefinitionScanner` 开始，`ClassPathScanningCandidateComponentProvider` 按 `@Component` 及其派生注解匹配，匹配结果生成 `BeanDefinition` 注册进容器。

`@Configuration` 交给 `ConfigurationClassPostProcessor` 处理，它本身是 `BeanFactoryPostProcessor`，所以在第 5 步生效；`@Autowired` 则归 `AutowiredAnnotationBeanPostProcessor`，它的接口声明在 5.3 之后变过，`InstantiationAwareBeanPostProcessorAdapter` 已废弃并在 6.0 移除。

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

## Bean 从生到死：回调顺序是固定的

`doCreateBean` 把造对象拆成三段：先 `createBeanInstance` 走构造器或工厂方法，再 `populateBean` 做属性注入，最后 `initializeBean` 跑初始化回调。第三步的返回值才是最终放进容器的对象，所以有没有被代理，看的是 `initializeBean` 返回了什么。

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

`initializeBean` 内部的顺序固定，任何一步都依赖前一步的结果；回调发生在属性注入之后、代理生成之前，四步走完才返回最终对象。

- `BeanNameAware` / `BeanClassLoaderAware` / `BeanFactoryAware` 等 `*Aware` 回调
- 所有 `BeanPostProcessor.postProcessBeforeInitialization`
- `@PostConstruct` → `InitializingBean.afterPropertiesSet()` → `init-method`
- 所有 `BeanPostProcessor.postProcessAfterInitialization`（AOP 代理在这一步生成）

销毁阶段按相反顺序走：`@PreDestroy`，然后是 `DisposableBean.destroy()` 和 `destroy-method`。

## 代理晚于初始化：@PostConstruct 拦不到

常见误解是「实例化之后、初始化之前就套上代理」。实际顺序由 `AbstractAutoProxyCreator` 决定：它实现的是 `postProcessAfterInitialization`，初始化回调全部跑完才轮到织入。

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

`@PostConstruct` 里执行的方法因此走的是原始对象，此时还没有代理，方法内部的 self-invocation 不可能被切面拦到。返回给容器的却是代理对象，之后注入到别处的都是代理，但 Bean 内部的 `this` 始终指向原始对象。

### JDK 接口代理还是 CGLIB

`ProxyFactory.getProxy()` 最终交给 `AopProxy` 的两个实现。选哪个只看目标类有没有实现接口：

| 条件 | 实现 | 限制 |
|---|---|---|
| 目标类实现了接口 | `JdkDynamicAopProxy` | 只能按接口调用，注入时用接口类型 |
| 无接口 | `CglibAopProxy` | 不能代理 final 类和 final 方法 |

Spring Boot 2.x 起 `spring.aop.proxy-target-class` 默认为 `true`，也就是默认走 CGLIB，所以「按接口注入」在 Boot 项目里通常不再必要。CGLIB 已被重打包进 `spring-core`（`org.springframework.cglib`），不需要额外引入 `cglib` 依赖，显式加反而可能撞上 JDK 版本不兼容的旧版本。

## 自调用：this 绕过了代理

`JdkDynamicAopProxy.invoke` 会先取出该方法的拦截器链。空链直接反射调用，非空则走 `ReflectiveMethodInvocation.proceed()` 逐个执行拦截器。

```java
List<Object> chain = this.advised.getInterceptorsAndDynamicInterceptionAdvice(method, targetClass);
if (chain.isEmpty()) {
    retVal = AopUtils.invokeJoinpointUsingReflection(target, method, argsToUse);
} else {
    invocation = new ReflectiveMethodInvocation(proxy, target, method, args, targetClass, chain);
    retVal = invocation.proceed();
}
```

这就是自调用失效的机制来源：`this.method()` 不经过 `proxy.invoke`，拦截器链根本不会被取出来，事务、缓存这类挂在代理上的逻辑全部静默跳过。要绕开有三条路：注入自身代理、用 `AopContext.currentProxy()`（需 `exposeProxy=true`）、把方法拆到另一个 Bean。

## 声明式事务也挂在这条代理链上

`@EnableTransactionManagement` 导入 `ProxyTransactionManagementConfiguration`，它产出三样东西：`AnnotationTransactionAttributeSource` 解析方法上的 `@Transactional` 属性，`TransactionInterceptor` 作为 `MethodInterceptor` 负责调用前后开启、提交和回滚。

Advisor 把两者绑在一起，成为 `AbstractAutoProxyCreator` 的候选拦截器；`@Transactional` 的方法在创建代理时会被它匹配到。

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

拦截逻辑本身在 `TransactionAspectSupport.invokeWithinTransaction`。先按方法取事务属性、决定事务管理器，再开启事务执行 `invocation.proceed()`，最后按返回值或异常提交或回滚。

```java
protected Object invokeWithinTransaction(Method method, @Nullable Class<?> targetClass,
        final InvocationCallback invocation) throws Throwable {
    TransactionAttributeSource tas = getTransactionAttributeSource();
    final TransactionAttribute txAttr = (tas != null ? tas.getTransactionAttribute(method, targetClass) : null);
    final PlatformTransactionManager tm = determineTransactionManager(txAttr);
    // 开启事务 → invocation.proceed() → 按返回/异常提交或回滚
}
```

事务拦截器和普通切面走的是同一条代理链，所以链没被触发时，事务注解写得再全也没有执行机会。我排查这类问题时，先确认调用有没有经过代理，再核对异常类型；顺序反了会在注解和配置上白费半天。

## 四类写法：事务拦截器看不到

拦截器链是否执行、异常是否传得回来，决定了事务拦截器能不能工作。四类常见写法正好各踩一个条件：前两类在代理之外，后两类异常没传回来。

- 同类内部调用：不经过代理，拦截器链不执行
- 方法为 private 或 final：代理无法覆盖，CGLIB 也无法重写 final
- 异常被 try-catch 吞掉：拦截器看不到异常，按正常返回提交
- 抛出受检异常：默认只对 `RuntimeException` 和 `Error` 回滚

受检异常要 `@Transactional(rollbackFor = Exception.class)` 显式声明。另外 `propagation = REQUIRES_NEW` 会真的开新连接，在已有事务里调用时要留意连接池耗尽。

## 请求进来：DispatcherServlet 的四步

容器里的 Controller 单例最终由 `DispatcherServlet` 调用。`doDispatch` 的主干只有四步：定位处理器、选适配器、执行、渲染。

```java
protected void doDispatch(HttpServletRequest request, HttpServletResponse response) throws Exception {
    mappedHandler = getHandler(processedRequest);              // 1 由 HandlerMapping 定位处理器
    HandlerAdapter ha = getHandlerAdapter(mappedHandler.getHandler());  // 2 选适配器
    mv = ha.handle(processedRequest, response, mappedHandler.getHandler());  // 3 执行
    processDispatchResult(processedRequest, response, mappedHandler, mv, dispatchException);  // 4 渲染
}
```

`HandlerMapping` 把 URL 映到处理器，`RequestMappingHandlerMapping` 负责注解式 Controller；`HandlerAdapter` 则抹平调用方式的差异。参数解析和返回值处理都在 `RequestMappingHandlerAdapter` 里，分别交给 `HandlerMethodArgumentResolver` 和 `HandlerMethodReturnValueHandler` 完成。

`ViewResolver` 只在返回视图名时参与，`@ResponseBody` 走 `HttpMessageConverter`，不经过视图解析。第 4 步之前还会执行 `HandlerInterceptor` 的三个回调：`preHandle`、`postHandle`、`afterCompletion`；异常最终落到 `HandlerExceptionResolver`，`@ControllerAdvice` 的 `@ExceptionHandler` 就在这一环被调用。

## 相关阅读

- [Spring Boot 3 自动配置静默失效](/backend/springBoot)：自动配置与启动流程如何建立在容器之上
- [JNA 调 .so：long、内存与回调](/backend/jna)：需要调原生库时的 JNI/JNA 选择
- [Redis 变慢：单线程、编码与切主](/backend/redis)：Spring 缓存抽象背后的数据结构
- [Netty 一条线程管几百连接](/backend/netty)：Reactor 模型在 Netty 里的落地
