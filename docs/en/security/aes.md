---
isTimeLine: true
title: "AES vs RSA: Choosing Between Symmetric and Asymmetric Encryption"
description: Division of labor between symmetric and asymmetric encryption, key and mode selection, with Java implementation. Focuses on why not to use AES/ECB, where RSA's encryption length limit comes from, and how to build hybrid encryption outside of TLS.
date: 2024-05-21
updated: 2026-12-30
tags:
- AES
- RSA
- Symmetric encryption
- Asymmetric encryption
- Java
- Encryption Algorithm
categories:
- Information Security
- Security
- Encryption Technology
head:
- - meta
  - name: keywords
    content: AES,RSA,Symmetric encryption,Asymmetric encryption,AES/GCM,Encryption mode,Java encryption,Hybrid encryption,Key Management
translatedFrom: 97dfdb58ca04200f
---
# AES vs RSA: Choosing Between Symmetric and Asymmetric Encryption

AES and RSA solve different problems: the former encrypts data, while the latter encrypts keys.

Each is straightforward on its own, but when combined for hybrid encryption, choosing modes and padding is easy to get wrong.

## The Short Answer

For bulk data encryption (files, fields, message bodies), use AES-256-GCM. Symmetric encryption offers high throughput and includes authentication.

For key exchange, digital signatures, and certificates, use RSA-2048 or higher, or ECDSA/Ed25519. This type of asymmetric encryption can be shared publicly.

If you need to transfer large files while preventing man-in-the-middle attacks, use hybrid encryption: negotiate a key with RSA/ECDSA and encrypt data with AES.

This is how TLS works.

Asymmetric encryption is responsible for "delivering the key securely," while symmetric encryption is responsible for "actually moving the data."

Using RSA to directly encrypt business data is a common misuse, due to its length limit.

## AES: Symmetric Encryption

AES (Advanced Encryption Standard) uses the same key for encryption and decryption.

Keys support 128/192/256 bits, and plaintext is processed in 128-bit blocks.

### Encryption Process

1. Key generation: choose a 128-, 192-, or 256-bit key
2. Data blocking: split plaintext into 128-bit blocks; pad the final incomplete block according to the padding rule
3. Multiple rounds of transformations: each round includes byte substitution (SubBytes), row shifting (ShiftRows), column mixing (MixColumns), and AddRoundKey

The number of rounds is determined by the key length; all three key sizes use 128-bit blocks.

AES-128 has 10 rounds, AES-192 has 12 rounds, and AES-256 has 14 rounds.

Decryption is the inverse of the above steps: InvSubBytes, InvShiftRows, InvMixColumns, and AddRoundKey, in reverse order.

### Modes of Operation: Do Not Use ECB

AES is just a block cipher; in practice, encryption requires a mode of operation, and this is where mistakes are most common.

ECB provides no authentication; identical plaintext blocks produce identical ciphertext blocks, and an encrypted image can still reveal its outline.

When ECB encrypts records with the same structure, identical byte blocks appear in the same positions in the ciphertext.

For example, with ID numbers or amount fields, an attacker can tell which rows are equal without decrypting.

CBC requires a random IV, and the IV must not be reused; it prevents pattern leakage but does not prevent tampering.

CTR turns a block cipher into a stream cipher; the counter likewise must not be reused, and it provides no authentication.

GCM verifies integrity during encryption, is recommended as the default option, and its IV should be 96 bits and never reused.

When writing new code, I only choose GCM and never touch ECB.

### Java Implementation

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

Key points:

- `AES/GCM/NoPadding` uses no padding; GCM includes an authentication tag
- IV must be randomly generated and stored alongside the ciphertext (usually prefixed to the ciphertext), and reusing an IV under the same key directly compromises GCM's security
- `AES/ECB/PKCS5Padding` from old tutorials may run, but should not appear in new code

## RSA: Asymmetric Encryption

RSA uses a key pair: public key for encryption, private key for decryption.

Its security is based on the integer factorization problem: given n = p×q, deriving p and q is computationally infeasible.

### Key Generation Process

1. Choose two large primes p and q
2. Compute n = p × q as the modulus
3. Compute Euler's totient φ(n) = (p−1)(q−1)
4. Choose an integer e such that 1 < e < φ(n) and e is coprime to φ(n) (commonly 65537)
5. Compute d such that d × e ≡ 1 (mod φ(n))
6. Public key (e, n), private key (d, n)

Encryption: C = M^e mod n; decryption: M = C^d mod n.

### Key Length and a Hard Limit

1024 bits is no longer secure and should not be used in new systems; 2048 bits is the current minimum requirement.

3072/4096 bits provide a larger security margin but are slower.

The amount of data RSA can encrypt is constrained by the key length.

With a 2048-bit key and PKCS#1 v1.5 padding, for example, a single block can hold at most 245 bytes.

This is the result of subtracting 11 bytes of padding overhead from the 256-byte key capacity.

Anything larger must be split into chunks, and chunked encryption is prone to padding oracle-type issues.

Therefore, the correct use of RSA is to encrypt symmetric keys (around 32 bytes), not business data.

### Java Implementation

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

Key points:

- The "ECB" in `RSA/ECB/...` does not represent a block mode; RSA only handles a single block, and this notation is legacy
- Use OAEP for padding, not PKCS1Padding (the latter has a padding oracle attack surface)
- Ciphertext must be Base64- or Hex-encoded before transmission/storage; directly converting binary to a string loses bytes
- Signing with a 4096-bit key takes about 4 times as long as with a 2048-bit key; evaluate this for high-frequency signing on the server

### Extracting the Public Key from the Private Key

The PKCS#8 structure of an RSA private key includes CRT parameters (modulus n, public exponent e, private exponent d, p, q, etc.).

Therefore, the public key can be reconstructed from the private key.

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

Only private keys in CRT format can do this; if the private key has been stripped down to just (d, n), the public exponent e cannot be recovered.

## How the Two Work Together

TLS is the standard answer for this combination.

1. The client and server negotiate a session key using RSA or ECDHE
2. All subsequent traffic is encrypted with AES-GCM
3. The asymmetric part is used only once during the handshake

The same applies in self-built systems:

```
随机生成 AES-256 密钥 K
用对方的 RSA 公钥加密 K → 传输
双方用 K 做 AES-GCM 通信，密钥定期轮换
```

The benefit is minimizing the number of asymmetric operations while all high-volume traffic goes through symmetric encryption.

RSA decryption is several orders of magnitude slower than AES; this order cannot be reversed.

I prefer to confine the asymmetric part to the handshake step and leave everything afterward to symmetric encryption.

## Practice Points

| Item | Requirement |
|---|---|
| AES mode | Prefer GCM; CBC must use a random IV and never reuse it |
| IV / Nonce | Regenerate for every encryption, store with the ciphertext, and never reuse |
| RSA padding | OAEP SHA-256; do not use PKCS1 v1.5 |
| RSA key | Start at 2048 bits; treat 1024 bits as invalid |
| Ciphertext encoding | Base64 or Hex; never convert binary directly to a string |
| Key storage | Do not hard-code keys in code; use KMS, environment variables, or a key store |
| Authentication vs encryption | GCM includes integrity verification; CBC requires an additional HMAC |

## Related Reading

- [JNA: Calling Native Libraries from Java](/en/backend/jna): calling native crypto libraries such as OpenSSL
- [Spring Boot Auto-Configuration and Startup Process](/en/backend/springBoot): integrating key configuration and encryption services
- [Redis Principles and High-Availability Options](/en/backend/redis): how to handle sensitive data in the cache

## References

- [NIST SP 800-38D: GCM mode specification](https://csrc.nist.gov/pubs/sp/800/38/d/final)
- [RFC 8017: PKCS #1 RSA specification (including padding and length constraints)](https://www.rfc-editor.org/rfc/rfc8017)
- [Java Cryptography Architecture (JCA) Reference Guide](https://docs.oracle.com/en/java/javase/21/security/java-cryptography-architecture-jca-reference-guide.html)
- [AES (Advanced Encryption Standard) - Wikipedia](https://en.wikipedia.org/wiki/Advanced_Encryption_Standard)