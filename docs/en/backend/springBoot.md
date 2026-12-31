---
isTimeLine: true
sticky: 2
title: Spring Boot Auto-Configuration and Startup Process
description: Registration and filtering mechanisms of auto-configuration, the evaluation order of conditional annotations, key extension points in the startup process, and troubleshooting common cases where auto-configuration fails to take effect after changing the auto-configuration registration file from Spring Boot 2.x to 3.x.
date: 2023-07-15
updated: 2026-12-30
tags:
- Spring Boot
- Java
- Microservices
categories:
- Backend Technology
- Backend
- Backend Development
head:
- - meta
  - name: keywords
    content: Spring Boot,Auto Configuration,Conditional Annotations,Startup process,AutoConfiguration.imports,Spring Boot 3
translatedFrom: 9ff65612e57f4c57
---
# Spring Boot Auto-Configuration and Startup Process

After upgrading to Spring Boot 3.x, the auto-configuration of my custom starter silently stopped working.

The application starts normally, with no errors in the logs, and only during injection do I discover that the corresponding Bean does not exist.

The problem lies in one of the links: the registration file, loading order, or condition evaluation. You can only trace it back through the startup logs.

## Use --debug Negative matches to Locate the Problem

When troubleshooting, I first add `--debug` to the startup command.

The log prints `Positive matches` and `Negative matches`.

The former are auto-configurations that took effect, while the latter are those that did not, each with the specific reason for not matching.

If auto-configuration is loaded but the Bean does not exist, the condition usually is not met; check the reason in `Negative matches`.

If auto-configuration is not loaded at all, that is another matter: even the name is absent from `Negative matches`, so you need to check the registration file.

## Registration File Moved from spring.factories to imports

In 2.x, candidate auto-configurations are written in `META-INF/spring.factories`.

In 3.x, the location has changed, and they are written in `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`.

This file contains one class name per line.

| Version | Registration file |
|---|---|
| Spring Boot 2.x | `META-INF/spring.factories`, with the key `org.springframework.boot.autoconfigure.EnableAutoConfiguration` |
| Spring Boot 3.x | `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`, one class name per line |

In a 3.x project, continuing to use the 2.x `spring.factories` approach makes auto-configuration **silently not take effect**.

There is no error, just a missing Bean; this is the most common issue during upgrades or when building a custom starter.

`spring.factories` itself is not deprecated.

Extension points such as `ApplicationListener` and `EnvironmentPostProcessor` are still registered with it.

Only the location of auto-configuration classes has changed.

Classes in a custom starter must be annotated with `@AutoConfiguration`, not only `@Configuration`.

To exclude a single auto-configuration, you can write `@SpringBootApplication(exclude = DataSourceAutoConfiguration.class)`.

The configuration property `spring.autoconfigure.exclude` can do the same thing.

## Why Auto-Configuration Is Registered Last

`@SpringBootApplication` is a combination of three annotations, among which `@EnableAutoConfiguration` triggers the import of auto-configuration.

It also supports attributes such as `scanBasePackages` and `exclude` to override the default behavior.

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

The key to `@EnableAutoConfiguration` is `@Import(AutoConfigurationImportSelector.class)`.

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

`AutoConfigurationImportSelector` implements `DeferredImportSelector`.

It is deferred until the very end.

Therefore, auto-configuration classes are always registered after the user's own configuration classes.

User-declared `@Bean` definitions enter the container first.

When `@ConditionalOnMissingBean` in auto-configuration is evaluated and finds one already exists, it skips.

"Why did my Bean override the auto-configuration" and "Why did the auto-configuration not take effect" are two sides of the same mechanism.

These condition annotations all belong to the `@Conditional` family; four are commonly used.

`@ConditionalOnClass` checks whether the specified class exists on the classpath.

`@ConditionalOnMissingBean` checks whether a Bean of the same type exists in the container.

`@ConditionalOnProperty` checks whether the configuration property matches.

`@ConditionalOnWebApplication` only takes effect in a Web application.

Taking the data source as an example, annotate the class with `@ConditionalOnClass(DataSource.class)`.

Annotate the method with `@ConditionalOnMissingBean`:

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

The evaluation of `@ConditionalOnMissingBean` depends on the currently registered Bean definitions.

The order among auto-configuration classes directly affects the result.

Use these three annotations to control the order:

```java
@AutoConfiguration(after = DataSourceAutoConfiguration.class)
@AutoConfiguration(before = JpaAutoConfiguration.class)
@AutoConfigureOrder(Ordered.HIGHEST_PRECEDENCE)  // 数值越小越早
```

If two auto-configuration classes both declare a Bean of the same type and neither adds `@ConditionalOnMissingBean`, the result depends on the order.

An incorrect order may cause a startup error, or the behavior may drift across versions.

On the user configuration class side, `@Configuration(proxyBeanMethods = true)` is the default.

It generates a subclass using CGLIB.

When the same `@Bean` method is called multiple times, the same instance is returned.

When set to `false`, no proxy is generated, and direct calls between methods really do execute the method body multiple times.

This is a common cause of "I clearly wrote `@Bean`, yet it creates a new one every time."

The difference between `@Configuration` and `@Component` lies in this proxy layer; the latter does not have it.

## Where Extension Points Can Hook into the Startup Flow

The main flow of `SpringApplication.run()` in Spring Boot 3.x is as follows:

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

During the Environment preparation stage, `EnvironmentPostProcessor` can be used to dynamically inject configuration.

Encrypted configuration and configuration centers hook in here.

The priority of configuration itself, from low to high, is `application.yml`, profile-specific files, environment variables, and command-line arguments.

The Banner printed at startup can also be changed by placing custom content in `resources/banner.txt`.

`refresh()` is when singleton Beans are actually created.

`@PostConstruct`, `InitializingBean`, and `ContextRefreshedEvent` all occur after or during this.

`ApplicationRunner` and `CommandLineRunner` are executed in a mixed order sorted by `@Order`.

It does not run one category to completion before running the other.

Since 2.6, circular references are prohibited by default.

Older projects will report `BeanCurrentlyInCreationException` at startup.

`spring.main.allow-circular-references=true` only stops the bleeding; the cycle remains.

## If Startup Is Slow, Check the startup Endpoint First

After adding `spring-boot-starter-actuator`, access `/actuator/startup`.

It gives the duration of each startup step.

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

This is more convenient than scattering `System.nanoTime()` throughout the code.

## Three Phenomena That Trip People Up

If auto-configuration is not loaded at all, go back and check whether `spring.factories` in the 3.x project has not yet been migrated.

If the Bean you want to override is not successfully overridden, a common cause is different method names, leaving two instances coexisting; alternatively, the auto-configuration class may lack `@ConditionalOnMissingBean`.

When startup reports a circular dependency, find the dependency cycle first; do not rush to disable the check that has been enabled by default since 2.6.

## Related Reading

- [Spring Container, AOP, and Declarative Transaction Implementation](/en/backend/spring): Containers, AOP, and Bean lifecycle
- [Docker from Beginner to Practice](/en/devops/docker): Building and running application images
- [Kafka Storage and Replication Mechanisms](/en/backend/kafka): Message-driven services and configuration
- [AES vs. RSA: How to Choose Between Symmetric and Asymmetric Encryption](/en/security/aes): How to handle keys and sensitive fields in configuration

## References

- [Spring Boot Auto-configuration Official Documentation](https://docs.spring.io/spring-boot/reference/using/auto-configuration.html)
- [Spring Boot 3.0 Migration Guide](https://github.com/spring-projects/spring-boot/wiki/Spring-Boot-3.0-Migration-Guide)
- [Spring Framework: Container Extension Points](https://docs.spring.io/spring-framework/reference/core/beans/factory-extension.html)