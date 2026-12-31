---
isTimeLine: true
sticky: 2
title: Spring Boot 自动配置与启动流程
description: 自动配置的注册与筛选机制、条件注解的生效顺序、启动流程的关键扩展点，以及 Spring Boot 2.x 到 3.x 更换自动配置注册文件后常见的不生效问题排查。
date: 2023-07-15
updated: 2026-12-30
tags:
- Spring Boot
- Java
- 微服务
categories:
- 后端技术
- Backend
- 后端开发
head:
- - meta
  - name: keywords
    content: Spring Boot,自动配置,条件注解,启动流程,AutoConfiguration.imports,Spring Boot 3
---

# Spring Boot 自动配置与启动流程

升级到 Spring Boot 3.x 后，我自建 starter 的自动配置静默不生效。

应用照常启动，日志里没有报错，直到注入时才发现对应的 Bean 不存在。

问题出在注册文件、加载顺序或条件判断中的某一环，只能顺着启动日志往回找。

## 拿 --debug 的 Negative matches 定位

排查时我先在启动命令里加 `--debug`。

日志会打印 `Positive matches` 和 `Negative matches`。

前者是生效的自动配置，后者是没生效的，每条都附了不匹配的具体原因。

自动配置加载了但 Bean 不存在，通常是条件不满足，去 `Negative matches` 里看原因。

自动配置完全没加载是另一回事，`Negative matches` 里连名字都没有，得去查注册文件。

## 注册文件从 spring.factories 换到了 imports

2.x 的候选自动配置写在 `META-INF/spring.factories`。

3.x 换了位置，写成 `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`。

这个文件一行写一个类名。

| 版本 | 注册文件 |
|---|---|
| Spring Boot 2.x | `META-INF/spring.factories`，键为 `org.springframework.boot.autoconfigure.EnableAutoConfiguration` |
| Spring Boot 3.x | `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`，一行一个类名 |

在 3.x 项目里沿用 2.x 的 `spring.factories` 写法，自动配置会**静默不生效**。

没有报错，只是 Bean 不存在，这是升级或自建 starter 时最常见的问题。

`spring.factories` 本身没有废弃。

`ApplicationListener`、`EnvironmentPostProcessor` 等扩展点仍用它注册。

换的只有自动配置类的位置。

自建 starter 的类上要标 `@AutoConfiguration`，不能只写 `@Configuration`。

排除单个自动配置可以写 `@SpringBootApplication(exclude = DataSourceAutoConfiguration.class)`。

配置项 `spring.autoconfigure.exclude` 也能做到同样的事。

## 自动配置为什么排在最后

`@SpringBootApplication` 是三个注解的组合，其中 `@EnableAutoConfiguration` 触发自动配置导入。

同时支持 `scanBasePackages`、`exclude` 等属性覆盖默认行为。

```java
@SpringBootConfiguration
@EnableAutoConfiguration
@ComponentScan(excludeFilters = {
    @Filter(type = FilterType.CUSTOM, classes = TypeExcludeFilter.class),
    @Filter(type = FilterType.CUSTOM, classes = AutoConfigurationExcludeFilter.class)
})
public @interface SpringBootApplication {
}
```

`@EnableAutoConfiguration` 的关键是 `@Import(AutoConfigurationImportSelector.class)`。

```java
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Documented
@Inherited
@AutoConfigurationPackage
@Import(AutoConfigurationImportSelector.class)
public @interface EnableAutoConfiguration {
}
```

`AutoConfigurationImportSelector` 实现了 `DeferredImportSelector`。

它会延迟到最后才处理。

所以自动配置类总是在用户自己的配置类之后注册。

用户声明的 `@Bean` 先入容器。

自动配置里的 `@ConditionalOnMissingBean` 判断时发现已存在，就跳过。

「为什么我的 Bean 覆盖了自动配置」和「为什么自动配置没生效」是同一机制的两面。

这些条件注解都在 `@Conditional` 系列里，常用的有四个。

`@ConditionalOnClass` 看 classpath 有没有指定类。

`@ConditionalOnMissingBean` 看容器里有没有同类型 Bean。

`@ConditionalOnProperty` 看配置项是否匹配。

`@ConditionalOnWebApplication` 只在 Web 应用里生效。

以数据源为例，类上标 `@ConditionalOnClass(DataSource.class)`。

方法上标 `@ConditionalOnMissingBean`：

```java
@AutoConfiguration
@ConditionalOnClass(DataSource.class)
public class DataSourceAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public DataSource dataSource() {
        // ...
    }
}
```

`@ConditionalOnMissingBean` 的判定依赖当前已注册的 Bean 定义。

自动配置类之间的先后顺序会直接影响结果。

控制顺序用这三个注解：

```java
@AutoConfiguration(after = DataSourceAutoConfiguration.class)
@AutoConfiguration(before = JpaAutoConfiguration.class)
@AutoConfigureOrder(Ordered.HIGHEST_PRECEDENCE)  // 数值越小越早
```

两个自动配置类都声明同类型 Bean，又都没加 `@ConditionalOnMissingBean`，结果就取决于顺序。

顺序不对可能启动报错，也可能行为随版本漂移。

用户配置类这边，`@Configuration(proxyBeanMethods = true)` 是默认值。

它会用 CGLIB 生成子类。

同一个 `@Bean` 方法被多次调用时，返回的是同一个实例。

设为 `false` 后不生成代理，方法间直接调用会真的执行多次方法体。

这是「明明写了 `@Bean` 却每次都 new 一个」的常见原因。

`@Configuration` 与 `@Component` 的差别就在这层代理，后者没有。

## 启动流程里能挂扩展点的地方

`SpringApplication.run()` 的主干在 Spring Boot 3.x 是这样的：

```java
public ConfigurableApplicationContext run(String... args) {
    StartupInfo startupInfo = StartupInfo.getStarted();
    try {
        // 1. 创建 BootstrapContext（3.x 新增，供 AOT / 懒加载使用）
        // 2. 准备 Environment：加载配置、触发 EnvironmentPostProcessor
        // 3. 打印 Banner、创建 ApplicationContext
        // 4. prepareContext：执行 ApplicationContextInitializer、注册主类 Bean 定义
        // 5. refreshContext：调用 AbstractApplicationContext.refresh()，创建单例 Bean
        // 6. callRunners：执行 ApplicationRunner / CommandLineRunner
    } catch (Throwable ex) {
        handleRunFailure(context, ex, listeners);
        throw new IllegalStateException(ex);
    }
}
```

Environment 准备阶段可以用 `EnvironmentPostProcessor` 动态注入配置。

加密配置和配置中心就挂在这里。

配置本身的优先级从低到高是 `application.yml`、profile 专属文件、环境变量、命令行参数。

启动时打印的 Banner 也能换，把自定义内容放进 `resources/banner.txt`。

`refresh()` 才是真正创建单例 Bean 的时刻。

`@PostConstruct`、`InitializingBean`、`ContextRefreshedEvent` 都在这之后或之中。

`ApplicationRunner` 与 `CommandLineRunner` 按 `@Order` 混合排序执行。

不会先跑完一类再跑另一类。

2.6 起默认禁止循环引用。

老项目启动会报 `BeanCurrentlyInCreationException`。

`spring.main.allow-circular-references=true` 只是止血，环还在。

## 启动慢先看 startup 端点

加 `spring-boot-starter-actuator` 后访问 `/actuator/startup`。

它会给出每个启动步骤的耗时。

```yaml
management:
  endpoint:
    startup:
      enabled: true
  endpoints:
    web:
      exposure:
        include: startup
```

这比在代码里到处打 `System.nanoTime()` 省事。

## 卡住人的三条现象

自动配置完全没加载，回头查 3.x 项目里的 `spring.factories` 是不是还没换。

想覆盖的 Bean 没覆盖成功，常见原因是方法名不同，两个实例并存；也可能自动配置类没加 `@ConditionalOnMissingBean`。

启动报循环依赖时先找依赖环，别急着关掉 2.6 起默认的检查。

## 相关阅读

- [Spring 容器、AOP 与声明式事务的实现](/backend/spring)：容器、AOP 与 Bean 生命周期
- [Docker 生产落地笔记：镜像瘦身、数据持久化与线上排障](/devops/docker)：应用镜像的构建与运行
- [Kafka 存储与复制机制](/backend/kafka)：消息驱动的服务与配置
- [AES 与 RSA：对称与非对称加密怎么选](/security/aes)：配置里的密钥与敏感字段怎么处理

## 参考

- [Spring Boot 自动配置官方文档](https://docs.spring.io/spring-boot/reference/using/auto-configuration.html)
- [Spring Boot 3.0 迁移指南](https://github.com/spring-projects/spring-boot/wiki/Spring-Boot-3.0-Migration-Guide)
- [Spring Framework：容器扩展点](https://docs.spring.io/spring-framework/reference/core/beans/factory-extension.html)
