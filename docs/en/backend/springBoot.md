---
isTimeLine: true
sticky: 2
title: Boot 3 Auto-Configuration Silent Failure
description: "After upgrading to Spring Boot 3.x, a custom starter's auto-configuration silently fails to take effect: the registration change from spring.factories to AutoConfiguration.imports, the load ordering and conditional annotations determined by DeferredImportSelector, startup extension points, and --debug troubleshooting."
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
    content: Spring Boot,Auto-configuration,Conditional Annotation,Startup Process,AutoConfiguration.imports,Spring Boot 3
translatedFrom: 6fef0ffb718c7247
---
# Boot 3 Auto-Configuration Silent Failure

After upgrading to Spring Boot 3.x, a custom starter's auto-configuration silently stops working: the application starts normally and the logs show no errors, but the corresponding bean is missing when injection is attempted. The problem lies in one of three places: the registration file, the loading order, or the condition checks. You can only trace it back through these three areas one by one.

## Silent failure: the registration file moved

In Spring Boot 2.x, candidate auto-configuration classes are listed in `META-INF/spring.factories` under the key `org.springframework.boot.autoconfigure.EnableAutoConfiguration`; 3.x moved this list to `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`, with one class name per line.

| Version | Registration file |
|---|---|
| Spring Boot 2.x | `META-INF/spring.factories`, with the key `org.springframework.boot.autoconfigure.EnableAutoConfiguration` |
| Spring Boot 3.x | `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`, one class name per line |

If a 3.x project keeps using the 2.x `spring.factories` approach, auto-configuration silently fails: there is no error, only a missing bean. This is the most common problem when upgrading or building a custom starter. `spring.factories` itself is not deprecated; extension points such as `ApplicationListener` and `EnvironmentPostProcessor` are still registered there. Only the location of auto-configuration classes has changed.

The auto-configuration class in a custom starter must be annotated with `@AutoConfiguration`, not just `@Configuration`; to exclude a single auto-configuration, you can use `@SpringBootApplication(exclude = DataSourceAutoConfiguration.class)`, and the `spring.autoconfigure.exclude` property can achieve the same result.

## Why auto-configuration is processed last

`@SpringBootApplication` is a combination of three annotations, of which `@EnableAutoConfiguration` triggers auto-configuration import and also supports overriding the default behavior with attributes such as `scanBasePackages` and `exclude`.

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

`AutoConfigurationImportSelector` implements `DeferredImportSelector`, so it is deferred until the very end. As a result, auto-configuration classes are always registered after the user's own configuration classes, and user-declared `@Bean` methods enter the container first. When evaluating `@ConditionalOnMissingBean` in auto-configuration, the bean is skipped if it already exists. “Why did my bean override the auto-configuration?” and “Why didn't the auto-configuration take effect?” are two sides of the same mechanism.

Conditional annotations come from the `@Conditional` family: `@ConditionalOnClass` checks the classpath, `@ConditionalOnMissingBean` checks for a bean of the same type in the container, `@ConditionalOnProperty` checks configuration, and `@ConditionalOnWebApplication` applies only to web applications. Annotate the data source class with `@ConditionalOnClass(DataSource.class)` and the method with `@ConditionalOnMissingBean`.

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

The evaluation of `@ConditionalOnMissingBean` depends on the bean definitions currently registered, so the ordering between auto-configuration classes directly affects the result. Use these three annotations to control the order.

```java
@AutoConfiguration(after = DataSourceAutoConfiguration.class)
@AutoConfiguration(before = JpaAutoConfiguration.class)
@AutoConfigureOrder(Ordered.HIGHEST_PRECEDENCE)  // 数值越小越早
```

If two auto-configuration classes both declare beans of the same type and neither has `@ConditionalOnMissingBean`, the result depends on their order; an incorrect order may cause a startup error, or the behavior may drift across versions.

On the user configuration class side, `@Configuration(proxyBeanMethods = true)` is the default. Spring generates a CGLIB subclass, so the same `@Bean` method returns the same instance when called multiple times. When set to `false`, no proxy is generated, and direct calls between methods will actually execute the method body multiple times. This is a common reason for “I wrote `@Bean`, but a new instance is created every time”; the difference between `@Configuration` and `@Component` is precisely this proxy layer, which the latter does not have.

## What can be hooked into the startup flow

The main flow of `SpringApplication.run()` in Spring Boot 3.x looks like this. From the Environment to refresh, several extension points fall within these steps.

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

During Environment preparation, `EnvironmentPostProcessor` can be used to inject configuration dynamically; encrypted configuration and configuration centers hook in here. The priority of configuration itself, from lowest to highest, is `application.yml`, profile-specific files, environment variables, and command-line arguments. The Banner printed at startup can also be changed by placing custom content in `resources/banner.txt`.

`refresh()` is when singleton beans are actually created. `@PostConstruct`, `InitializingBean`, and `ContextRefreshedEvent` all occur after or during this phase.

`ApplicationRunner` and `CommandLineRunner` are ordered together by `@Order`; one type is not run completely before the other. Starting with Spring Boot 2.6, circular references are disabled by default, and older projects fail to start with `BeanCurrentlyInCreationException`. When you encounter this error, look for the dependency cycle first instead of rushing to disable the default check; `spring.main.allow-circular-references=true` only stops the bleeding, and the cycle is still there.

When startup is slow, add `spring-boot-starter-actuator` and access `/actuator/startup`; it reports the time spent on each startup step. This saves you from scattering `System.nanoTime()` calls throughout the code.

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

## Not loaded or not effective

When troubleshooting, add `--debug` to the startup command, and the logs will print `Positive matches` and `Negative matches`. The former are auto-configurations that took effect, while the latter are those that did not, each with the specific reason for the mismatch.

If auto-configuration was loaded but the bean does not exist, a condition is usually not satisfied; check the reason in `Negative matches`. If the auto-configuration was not loaded at all, its name will not even appear in `Negative matches`, so check whether the registration file in the 3.x project has been switched to `AutoConfiguration.imports`. If the bean you intended to override was not overridden successfully, a common reason is that different method names caused two instances to coexist, or that the auto-configuration class lacks `@ConditionalOnMissingBean`.

## Related reading

- [Spring Annotation Failure: Container and Proxy Chain](/en/backend/spring): containers, AOP, and the bean lifecycle
- [Docker in Production: Images, Data, and Troubleshooting](/en/devops/docker): building and running application images
- [acks=all Still Loses Messages: ISR and Replicas](/en/backend/kafka): message-driven services and configuration
- [Don't use ECB with AES; RSA for key wrapping only](/en/security/aes): how to handle keys and sensitive fields in configuration

## References

- [Spring Boot auto-configuration official documentation](https://docs.spring.io/spring-boot/reference/using/auto-configuration.html)
- [Spring Boot 3.0 Migration Guide](https://github.com/spring-projects/spring-boot/wiki/Spring-Boot-3.0-Migration-Guide)
- [Spring Framework: Container Extension Points](https://docs.spring.io/spring-framework/reference/core/beans/factory-extension.html)