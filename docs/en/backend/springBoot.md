---
isTimeLine: true
sticky: 2
title: "Spring Boot 3 Auto-Configuration Silent Failure"
description: "After upgrading to Spring Boot 3.x, a custom starter's auto-configuration silently stops taking effect: the registration change from spring.factories to AutoConfiguration.imports, the load order and conditional annotations determined by DeferredImportSelector, startup extension points, and troubleshooting with --debug."
date: 2023-07-15
updated: 2026-12-31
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
    content: Spring Boot,Auto-configuration,Conditional annotations,Startup Process,AutoConfiguration.imports,Spring Boot 3
translatedFrom: 66896df8130001fc
---
# Spring Boot 3 Auto-Configuration Silent Failure

After upgrading to Spring Boot 3.x, a custom starter's auto-configuration silently stops taking effect: the application starts normally, there are no errors in the logs, and you only discover that the corresponding Bean does not exist when injecting it. The problem lies in one of three places: the registration file, the loading order, or the condition checks, so you have to trace back through these three areas one by one.

## Silent failure: the registration file moved

In Spring Boot 2.x, candidate auto-configurations are listed in `META-INF/spring.factories`, under the key `org.springframework.boot.autoconfigure.EnableAutoConfiguration`. In 3.x, this list moved to `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`, with one class name per line.

| Version | Registration file |
|---|---|
| Spring Boot 2.x | `META-INF/spring.factories`, key `org.springframework.boot.autoconfigure.EnableAutoConfiguration` |
| Spring Boot 3.x | `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`, one class name per line |

If a 3.x project still uses the 2.x `spring.factories` approach, auto-configuration silently stops taking effect: there are no errors, the Bean simply does not exist. This is the most common issue when upgrading or building a custom starter. `spring.factories` itself is not deprecated; extension points such as `ApplicationListener` and `EnvironmentPostProcessor` are still registered there. Only the location of auto-configuration classes changed.

A custom starter's auto-configuration class must be annotated with `@AutoConfiguration`, not just `@Configuration`. To exclude a single auto-configuration, you can use `@SpringBootApplication(exclude = DataSourceAutoConfiguration.class)`, and the `spring.autoconfigure.exclude` property achieves the same thing.

## Why auto-configuration is processed last

`@SpringBootApplication` is a combination of three annotations, among which `@EnableAutoConfiguration` triggers the import of auto-configurations and supports attributes such as `scanBasePackages` and `exclude` to override the default behavior.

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

`AutoConfigurationImportSelector` implements `DeferredImportSelector`, so it is deferred until the very end. Therefore, auto-configuration classes are always registered after your own configuration classes, and the `@Bean` declarations you define enter the container first. When `@ConditionalOnMissingBean` in an auto-configuration sees that a Bean already exists, it skips its own. "Why did my Bean override the auto-configuration?" and "Why didn't the auto-configuration take effect?" are two sides of the same mechanism.

Conditional annotations come from the `@Conditional` family: `@ConditionalOnClass` checks the classpath, `@ConditionalOnMissingBean` checks for a Bean of the same type in the container, `@ConditionalOnProperty` checks configuration, and `@ConditionalOnWebApplication` applies only to web applications. A data source class is annotated with `@ConditionalOnClass(DataSource.class)`, and its method with `@ConditionalOnMissingBean`.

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

`@ConditionalOnMissingBean` determines its result based on the Bean definitions currently registered, so the order between auto-configuration classes directly affects the outcome. Use these three annotations to control the order.

```java
@AutoConfiguration(after = DataSourceAutoConfiguration.class)
@AutoConfiguration(before = JpaAutoConfiguration.class)
@AutoConfigureOrder(Ordered.HIGHEST_PRECEDENCE)  // 数值越小越早
```

If two auto-configuration classes both declare a Bean of the same type and neither has `@ConditionalOnMissingBean`, the result depends on their order. The wrong order may cause an error at startup, or the behavior may drift from version to version.

On the user configuration class side, `@Configuration(proxyBeanMethods = true)` is the default. Spring uses CGLIB to generate a subclass, so multiple calls to the same `@Bean` method return the same instance. When set to `false`, no proxy is generated, and direct calls between methods really do execute the method body multiple times. This is a common reason for "I clearly wrote `@Bean`, but it creates a new one every time." The difference between `@Configuration` and `@Component` is exactly this proxy layer, which the latter does not have.

## What can hook into the startup flow

The main flow of `SpringApplication.run()` in Spring Boot 3.x looks like this. From Environment preparation to refresh, several extension points fit into these steps.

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

During the Environment preparation phase, `EnvironmentPostProcessor` can dynamically inject configuration; encrypted configuration and configuration centers hook in here. Configuration priority, from lowest to highest, is `application.yml`, profile-specific files, environment variables, and command-line arguments. You can also change the Banner printed at startup by placing custom content in `resources/banner.txt`.

`refresh()` is the point at which singleton Beans are actually created. `@PostConstruct`, `InitializingBean`, and `ContextRefreshedEvent` all occur during or after this step.

`ApplicationRunner` and `CommandLineRunner` are sorted and executed together based on `@Order`; one type does not run completely before the other. Since Spring Boot 2.6, circular references are disabled by default, and older projects will fail to start with `BeanCurrentlyInCreationException`. When you hit this error, find the dependency cycle first instead of rushing to disable the default check. `spring.main.allow-circular-references=true` only stops the bleeding; the cycle is still there.

When startup is slow, add `spring-boot-starter-actuator` and access `/actuator/startup`; it reports the time taken by each startup step. This is easier than sprinkling `System.nanoTime()` throughout the code.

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

## Not loaded, or not taking effect?

When troubleshooting, add `--debug` to the startup command, and the log will print `Positive matches` and `Negative matches`. The former are the auto-configurations that took effect, and the latter are those that did not, with the specific reason for each mismatch.

If an auto-configuration is loaded but the Bean does not exist, the condition is usually not satisfied; check the reason in `Negative matches`. If the auto-configuration is not loaded at all, its name will not even appear in `Negative matches`, so check whether the registration file in the 3.x project has been switched to `AutoConfiguration.imports`. If the Bean you wanted to override was not overridden successfully, a common cause is different method names resulting in two coexisting instances, or the auto-configuration class missing `@ConditionalOnMissingBean`.

## Related reading

- [Spring Annotation Failure: Container and Proxy Chain](/en/backend/spring): containers, AOP, and the Bean lifecycle
- [Docker in Production: Images, Data, and Troubleshooting](/en/devops/docker): building and running application images
- [Kafka acks=all Still Loses Messages: ISR and Replicas](/en/backend/kafka): message-driven services and configuration
- [Don't use ECB with AES; RSA for key wrapping only](/en/security/aes): how to handle keys and sensitive fields in configuration

## References

- [Spring Boot auto-configuration official documentation](https://docs.spring.io/spring-boot/reference/using/auto-configuration.html)
- [Spring Boot 3.0 Migration Guide](https://github.com/spring-projects/spring-boot/wiki/Spring-Boot-3.0-Migration-Guide)
- [Spring Framework: Container Extension Points](https://docs.spring.io/spring-framework/reference/core/beans/factory-extension.html)