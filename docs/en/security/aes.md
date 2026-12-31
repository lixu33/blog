---
isTimeLine: true
title: Don't use ECB with AES; RSA for key wrapping only
description: Two real-world entry points—ECB-encrypted images still reveal outlines, and a single 2048-bit RSA block holds only 245 bytes—to explain the costs of block modes and IV reuse, OAEP padding and key-length limits, and how hybrid encryption is assembled in TLS and self-built systems.
date: 2024-05-21
updated: 2026-12-31
tags:
- AES
- RSA
- Symmetric Encryption
- Asymmetric Encryption
- Java
- Encryption algorithm
categories:
- Information Security
- Security
- Encryption technology
head:
- - meta
  - name: keywords
    content: AES,RSA,Symmetric encryption,Asymmetric Encryption,AES/GCM,Encryption Mode,Java Encryption,Hybrid encryption,Key Management
translatedFrom: 9a9bc9afc3fd64e1
---
# Don't use ECB with AES; RSA for key wrapping only

Encrypt an image in ECB mode and the outline of the original image remains visible in the ciphertext; use 2048-bit RSA to directly encrypt business data and any plaintext over 245 bytes must be split into blocks, while splitting introduces risks such as padding oracle attacks. Both phenomena stem from the same division of labor: AES moves data with a single key, while RSA uses a key pair to securely deliver the AES key. If you treat RSA as a data encryption machine, the length limit will immediately stall the scheme. Using the two separately is not complicated; it is only when combining them for hybrid encryption that mode and padding choices become error-prone.

## ECB Ciphertext Still Reveals the Outline

AES (Advanced Encryption Standard) uses the same key for encryption and decryption. Keys support 128, 192, and 256 bits; plaintext is divided into 128-bit blocks and padded according to the padding rule if it is shorter than a full block. AES-128 has 10 rounds, AES-192 has 12 rounds, and AES-256 has 14 rounds. Each round performs byte substitution (SubBytes), row shifting (ShiftRows), column mixing (MixColumns), and round key addition (AddRoundKey) in sequence; decryption performs the inverse operations in reverse order. The algorithm itself is only a block cipher; actual encryption must be combined with an operating mode, and problems mostly occur at this step.

ECB is the simplest mode: identical plaintext blocks always produce identical ciphertext blocks, so identical byte blocks appear at the same positions in the ciphertext, and an attacker can see which rows are equal without decrypting. Encrypt an image with it and the outline is preserved as-is; encrypt ID numbers or amount fields and the equality relationships between records are directly exposed. ECB also provides no integrity check, so modifications to the ciphertext go undetected.

## CBC Lacks Authentication; a GCM IV Can Only Be Used Once

CBC requires a random IV for each message, and the IV must not repeat. This blocks pattern leakage, but CBC cannot detect ciphertext tampering and needs an additional HMAC layer. CTR turns a block cipher into a stream cipher; the counter likewise must not be reused, and it provides no authentication. GCM encrypts and checks integrity at the same time, making it a suitable default. An IV of 96 bits is recommended and must never be reused; repeating an IV under the same key directly breaks GCM's security. Large amounts of data such as files, fields, and message bodies should go to AES-256-GCM, which offers high throughput and authentication.

## In Java, the GCM IV Must Travel with the Ciphertext

In Java, use `AES/GCM/NoPadding`; this combination requires no padding, and GCM has its own authentication tag. The IV must be regenerated for every encryption and stored with the ciphertext, usually prepended to the ciphertext header. The old tutorial's `AES/ECB/PKCS5Padding` runs, but should not appear in new code.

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

When integrating this code into business logic, the IV and ciphertext must be stored together as one record; storing only the ciphertext makes it impossible to recover the plaintext. Encode ciphertext output as Base64 or Hex, because converting binary directly to a string loses bytes.

## The Single-Block Limit for 2048-bit RSA Is 245 Bytes

RSA uses a key pair, with the public key for encryption and the private key for decryption, and its security is based on integer factorization: given n = p×q, recovering p and q is computationally infeasible. When generating a key, first choose two large primes p and q, and compute the modulus n = p×q and Euler's totient φ(n) = (p−1)(q−1). Then choose an e coprime to φ(n) (65537 is commonly used), and find d such that d×e ≡ 1 (mod φ(n)). The public key is (e, n), the private key is (d, n), encryption is C = M^e mod n, and decryption is M = C^d mod n.

Key length directly determines the security boundary: 1024 bits is already insecure and must not be used in new systems; 2048 bits is the current minimum; 3072 or 4096 bits provide a larger security margin but are slower to compute. For asymmetric algorithms used in key exchange, digital signatures, and certificates, besides RSA-2048 and above, ECDSA or Ed25519 can also be chosen; the public keys of these algorithms can all be transmitted publicly. The stricter constraint is the length limit: a 2048-bit key with PKCS#1 v1.5 padding holds at most 245 bytes per block, which is the result of subtracting 11 bytes of padding overhead from the 256-byte key capacity. Plaintext beyond that must be split, and blockwise encryption easily introduces padding oracle-type problems.

Therefore RSA should only encrypt a symmetric key of around 32 bytes, while business data should go to AES. The Java implementation is as follows.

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

The "ECB" in `RSA/ECB/OAEPWithSHA-256AndMGF1Padding` does not represent a block mode; RSA only handles a single block, and this notation is a historical leftover. Use OAEP for padding, not PKCS1Padding, which has a padding oracle attack surface. Ciphertext must be Base64- or Hex-encoded before transmission and storage; converting binary directly to a string loses bytes. Signing with a 4096-bit key takes about 4 times as long as with a 2048-bit key, so high-frequency server-side signing scenarios need evaluation.

## The Public Key Can Be Recovered from the Private Key

The PKCS#8 structure of an RSA private key contains CRT parameters: the modulus n, public exponent e, private exponent d, and p and q are all inside, so the public key can be reconstructed from the private key. This works only with a CRT-format private key; if the private key is stripped down to just (d, n), the public exponent e cannot be recovered.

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

## Hybrid Encryption: RSA Only Touches the Handshake Step

TLS is the standard answer to this arrangement: during the handshake, the client and server use RSA or ECDHE to negotiate a session key, after which all traffic is encrypted with AES-GCM; the asymmetric part is used only once. A self-built system follows the same sequence: randomly generate an AES-256 key K, encrypt K with the other party's RSA public key and transmit it, then both sides use K for AES-GCM communication and rotate the key periodically.

```
随机生成 AES-256 密钥 K
用对方的 RSA 公钥加密 K → 传输
双方用 K 做 AES-GCM 通信，密钥定期轮换
```

This minimizes the number of asymmetric operations, and all high-volume traffic goes through symmetric encryption. RSA decryption is several orders of magnitude slower than AES, so this order cannot be reversed. Keys themselves must not be hardcoded; manage them with a KMS, environment variables, or a keystore.

## Related Reading

- [Calling .so with JNA: long, Memory, and Callbacks](/en/backend/jna): calling native cryptographic libraries such as OpenSSL
- [Spring Boot 3 Auto-Configuration Silent Failure](/en/backend/springBoot): integrating key configuration and encryption services
- [Redis Slowdown: Single Thread, Encoding, and Master Switchover](/en/backend/redis): how to handle sensitive data in cache

## References

- [NIST SP 800-38D: GCM Mode Specification](https://csrc.nist.gov/pubs/sp/800/38/d/final)
- [RFC 8017: PKCS #1 RSA Specification (Including Padding and Length Constraints)](https://www.rfc-editor.org/rfc/rfc8017)
- [Java Cryptography Architecture (JCA) Reference Guide](https://docs.oracle.com/en/java/javase/21/security/java-cryptography-architecture-jca-reference-guide.html)
- [AES (Advanced Encryption Standard) - Wikipedia](https://en.wikipedia.org/wiki/Advanced_Encryption_Standard)