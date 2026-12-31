---
isTimeLine: true
title: AES 别用 ECB，RSA 只包密钥
description: 用 ECB 加密图片仍能看出轮廓、2048 位 RSA 单块只能装 245 字节两个现场切入，讲清分组模式与 IV 复用的代价、OAEP 填充和密钥长度边界，以及 TLS 与自建系统里混合加密怎么搭。
date: 2024-05-21
updated: 2026-12-31
tags:
- AES
- RSA
- 对称加密
- 非对称加密
- Java
- 加密算法
categories:
- 信息安全
- Security
- 加密技术
head:
- - meta
  - name: keywords
    content: AES, RSA, 对称加密, 非对称加密, AES/GCM, 加密模式, Java 加密, 混合加密, 密钥管理
---

# AES 别用 ECB，RSA 只包密钥

用 ECB 模式加密一张图片，密文里仍能看出原图的轮廓；拿 2048 位 RSA 直接加密业务数据，明文超过 245 字节就得分段，而分段又会引入 padding oracle 一类的风险。两个现象背后是同一条分工：AES 用同一把密钥搬数据，RSA 用一对密钥把 AES 的密钥安全送出去，把 RSA 当数据加密机用，长度上限立刻会把方案卡死。两者分开用都不复杂，凑在一起做混合加密时，模式和填充的选择才容易出错。

## ECB 的密文还看得出轮廓

AES（Advanced Encryption Standard）加解密用同一个密钥，密钥支持 128、192、256 位，明文按 128 位分块、不足一块按填充规则补齐，AES-128 是 10 轮、AES-192 是 12 轮、AES-256 是 14 轮。每一轮依次做字节替换（SubBytes）、行移位（ShiftRows）、列混淆（MixColumns）和轮密钥加（AddRoundKey），解密时把这些步骤倒序做逆运算。算法本身只是分组密码，实际加密要配合工作模式，问题多半出在这一步。

ECB 是最省事的一种模式，相同明文块一定得到相同密文块，密文里相同位置会出现相同字节块，攻击者不用解密就能看出哪些行相等。拿它加密图片，轮廓原样保留；加密身份证号或金额字段，记录之间的相等关系直接暴露。ECB 也不带完整性校验，密文被改动同样无法察觉。

## CBC 缺认证，GCM 的 IV 只能一次

CBC 要求每个消息配一个随机 IV，且 IV 不能重复，这样能挡住模式泄露，但密文被篡改它发现不了，需要额外加一层 HMAC。CTR 把分组密码变成流密码，计数器同样不能重复使用，也不带认证。GCM 在加密的同时顺带校验完整性，适合当默认选项，IV 建议 96 位并且绝不复用；同一个密钥下重复 IV 会直接破坏 GCM 的安全性。文件、字段、消息体这类大量数据就交给 AES-256-GCM，吞吐高还带认证。

## Java 里 GCM 的 IV 要随密文走

Java 里用 `AES/GCM/NoPadding` 即可，这个组合不用填充，GCM 自带认证标签。IV 每次加密都必须重新生成，并随密文一起存储，通常前置在密文头部；老教程里的 `AES/ECB/PKCS5Padding` 能跑通，但不该出现在新代码里。

```java
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.security.SecureRandom;
import java.util.Base64;

public class AesGcmExample {
    private static final int GCM_TAG_BITS = 128;
    private static final int IV_BYTES = 12; // 96 位，GCM 推荐

    public static void main(String[] args) throws Exception {
        KeyGenerator keyGen = KeyGenerator.getInstance("AES");
        keyGen.init(256);
        SecretKey key = keyGen.generateKey();

        byte[] iv = new byte[IV_BYTES];
        new SecureRandom().nextBytes(iv); // 每次加密都必须重新生成

        String message = "Hello, World!";
        byte[] cipherText = encrypt(message.getBytes("UTF-8"), key, iv);
        System.out.println("cipher: " + Base64.getEncoder().encodeToString(cipherText));

        byte[] plain = decrypt(cipherText, key, iv);
        System.out.println("plain: " + new String(plain, "UTF-8"));
    }

    static byte[] encrypt(byte[] plain, SecretKey key, byte[] iv) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
        return cipher.doFinal(plain);
    }

    static byte[] decrypt(byte[] cipherText, SecretKey key, byte[] iv) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
        return cipher.doFinal(cipherText);
    }
}
```

把这段代码接进业务时，IV 和密文要作为一条记录一起存，只存密文就无法还原明文；密文输出按 Base64 或 Hex 编码，二进制直接转字符串会丢字节。

## 2048 位 RSA 的单块上限是 245 字节

RSA 用一对密钥，公钥加密、私钥解密，安全性建立在大整数分解上：已知 n = p×q，反推 p、q 在计算上不可行。生成密钥时先选两个大素数 p 和 q，计算模数 n = p×q 与欧拉函数 φ(n) = (p−1)(q−1)。再选一个与 φ(n) 互质的 e（常用 65537），求 d 使 d×e ≡ 1 (mod φ(n))，公钥是 (e, n)，私钥是 (d, n)，加密按 C = M^e mod n，解密按 M = C^d mod n。

密钥长度直接决定安全边界：1024 位已经不安全，不能再用于新系统，2048 位是当前最低要求，3072 或 4096 位安全边际更高，运算也更慢。密钥交换、数字签名和证书用的非对称算法，除了 RSA-2048 以上，也可以选 ECDSA 或 Ed25519，这类算法的公钥都能公开传递。更硬的约束是长度上限，2048 位密钥配 PKCS#1 v1.5 填充时单块最多 245 字节，这是 256 字节密钥容量减去 11 字节填充开销的结果；明文超过就要分段，分段加密又容易引入 padding oracle 类问题。

因此 RSA 只该用来加密 32 字节左右的对称密钥，业务数据交给 AES，Java 里的实现如下。

```java
import javax.crypto.Cipher;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.util.Base64;

public class RsaExample {
    public static void main(String[] args) throws Exception {
        KeyPairGenerator gen = KeyPairGenerator.getInstance("RSA");
        gen.initialize(2048);
        KeyPair pair = gen.generateKeyPair();
        PublicKey publicKey = pair.getPublic();
        PrivateKey privateKey = pair.getPrivate();

        String message = "Hello, World!";
        byte[] cipherText = encrypt(message.getBytes("UTF-8"), publicKey);
        // 密文是二进制，输出必须编码，否则直接 new String 会得到乱码
        System.out.println("cipher: " + Base64.getEncoder().encodeToString(cipherText));

        byte[] plain = decrypt(cipherText, privateKey);
        System.out.println("plain: " + new String(plain, "UTF-8"));
    }

    static byte[] encrypt(byte[] plain, PublicKey key) throws Exception {
        Cipher cipher = Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding");
        cipher.init(Cipher.ENCRYPT_MODE, key);
        return cipher.doFinal(plain);
    }

    static byte[] decrypt(byte[] cipherText, PrivateKey key) throws Exception {
        Cipher cipher = Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding");
        cipher.init(Cipher.DECRYPT_MODE, key);
        return cipher.doFinal(cipherText);
    }
}
```

`RSA/ECB/OAEPWithSHA-256AndMGF1Padding` 里的 "ECB" 不代表分组模式，RSA 只处理单块，这个写法是历史遗留；填充用 OAEP，不要用 PKCS1Padding，后者存在 padding oracle 攻击面。密文必须 Base64 或 Hex 编码后再传输和存储，二进制直接转字符串会丢字节；4096 位密钥的签名耗时约为 2048 位的 4 倍，服务端高频签名场景要评估。

## 私钥里能还原出公钥

RSA 私钥的 PKCS#8 结构里带着 CRT 参数，模数 n、公钥指数 e、私钥指数 d 以及 p、q 都在里面，所以可以从私钥重建公钥。只有 CRT 格式的私钥能这么做；私钥被剥离成仅含 (d, n) 时，公钥指数 e 就找不回来了。

```java
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.spec.RSAPrivateCrtKeySpec;
import java.security.spec.RSAPublicKeySpec;

KeyPairGenerator gen = KeyPairGenerator.getInstance("RSA");
gen.initialize(2048);
KeyPair pair = gen.generateKeyPair();
PrivateKey privateKey = pair.getPrivate();

KeyFactory keyFactory = KeyFactory.getInstance("RSA");
RSAPrivateCrtKeySpec privSpec = keyFactory.getKeySpec(privateKey, RSAPrivateCrtKeySpec.class);
RSAPublicKeySpec pubSpec =
        new RSAPublicKeySpec(privSpec.getModulus(), privSpec.getPublicExponent());
PublicKey publicKey = keyFactory.generatePublic(pubSpec);
```

## 混合加密：RSA 只碰握手这一步

TLS 是这套配合的标准答案：客户端与服务端在握手时用 RSA 或 ECDHE 协商出会话密钥，之后的流量全部用 AES-GCM 加密，非对称部分只用一次。自建系统照同样的顺序搭：随机生成 AES-256 密钥 K，用对方的 RSA 公钥加密 K 后传输，双方用 K 做 AES-GCM 通信并定期轮换密钥。

```
随机生成 AES-256 密钥 K
用对方的 RSA 公钥加密 K → 传输
双方用 K 做 AES-GCM 通信，密钥定期轮换
```

这样做把非对称运算次数降到最低，大流量全走对称加密；RSA 解密比 AES 慢几个数量级，这个顺序不能反。密钥本身不能写死在代码里，交给 KMS、环境变量或密钥库管理。

## 相关阅读

- [JNA 调 .so：long、内存与回调](/backend/jna)：调用 OpenSSL 等 native 加密库
- [Spring Boot 3 自动配置静默失效](/backend/springBoot)：密钥配置与加密服务的接入
- [Redis 变慢：单线程、编码与切主](/backend/redis)：缓存里敏感数据该怎么处理

## 参考

- [NIST SP 800-38D：GCM 模式规范](https://csrc.nist.gov/pubs/sp/800/38/d/final)
- [RFC 8017：PKCS #1 RSA 规范（含填充与长度约束）](https://www.rfc-editor.org/rfc/rfc8017)
- [Java Cryptography Architecture (JCA) Reference Guide](https://docs.oracle.com/en/java/javase/21/security/java-cryptography-architecture-jca-reference-guide.html)
- [AES (Advanced Encryption Standard) - Wikipedia](https://en.wikipedia.org/wiki/Advanced_Encryption_Standard)
