# 🚀 Quick Start: Arcium Encryption trong K3Hoot

## 5 phút setup và chạy!

### Bước 1: Cài đặt dependencies

```bash
cd k_3_hoot_program_arcium
yarn install
```

### Bước 2: Chạy encryption demo

```bash
yarn encryption:demo
```

**Output mong đợi:**

```
🔐 Arcium Encryption Demo for K3Hoot
============================================================

📡 Connected to: https://api.devnet.solana.com
👤 Owner: YourWalletAddress...

📚 Demo 1: Basic Quiz Answer Encryption
------------------------------------------------------------
✅ Encryption context created
   MXE Public Key: 671a55fab39f1175...
   Your Public Key: a7b8c9d0e1f2g3h4...

🔒 Encrypted Answer: B
   Ciphertext (hex): 3f4e5d6c7b8a9988...
   Nonce: 12345678901234567890

🔓 Decrypted Answer: B
   Original: B
   Match: ✅

...
```

---

## Sử dụng trong Code

### Import utilities

```typescript
import {
  createEncryptionContext,
  encryptQuizAnswer,
  answerToLetter,
} from "./tests/utils/arcium-encryption";
```

### Encrypt một câu trả lời

```typescript
// Setup encryption
const ctx = await createEncryptionContext(provider, program.programId);

// Encrypt answer "B" (index 1)
const encrypted = encryptQuizAnswer(ctx, 1);

// Use in transaction
await program.methods
  .addEncryptedQuestionBlock(
    questionIndex,
    encrypted.ciphertext,
    encrypted.publicKey,
    encrypted.nonce
  )
  .rpc();
```

### Validate user answer

```typescript
// User chọn answer
const userAnswer = 2; // "C"

// Encrypt
const userEncrypted = encryptQuizAnswer(ctx, userAnswer);

// Submit for MPC validation
await program.methods
  .validateAnswerOnchain(
    computationOffset,
    userEncrypted.ciphertext,
    userEncrypted.publicKey,
    userEncrypted.nonce,
    questionIndex
  )
  .rpc();

// Wait for result
await awaitComputationFinalization(provider, computationOffset, program.programId);
```

---

## File Structure

```
k_3_hoot_program_arcium/
├── tests/
│   ├── utils/
│   │   └── arcium-encryption.ts    ← Helper functions
│   └── k_3_hoot_program_arcium.ts  ← Full test examples
├── examples/
│   └── encryption-demo.ts           ← Demo script
├── docs/
│   ├── ENCRYPTION_GUIDE.md          ← Chi tiết documentation
│   └── QUICKSTART_ENCRYPTION.md     ← File này
└── programs/
    └── k_3_hoot_program_arcium/
        └── src/
            └── lib.rs               ← Rust program
```

---

## Helper Functions Cheatsheet

### 1. Create encryption context
```typescript
const ctx = await createEncryptionContext(provider, programId);
```

### 2. Encrypt answer (A/B/C/D)
```typescript
const encrypted = encryptQuizAnswer(ctx, 0); // A=0, B=1, C=2, D=3
```

### 3. Convert answer ↔ letter
```typescript
answerToLetter(1)      // → "B"
letterToAnswer("C")    // → 2
```

### 4. Pad data to 32 bytes
```typescript
const padded = padTo32Bytes(data);
```

### 5. Convert nonce to u128
```typescript
const nonce128 = nonceToU128(nonceBytes);
```

---

## Test Commands

```bash
# Chạy full test suite
yarn test

# Chạy encryption demo
yarn encryption:demo

# Build program
yarn build

# Format code
yarn lint:fix
```

---

## Encryption Flow Summary

```
Creator → Encrypt answer → Store on-chain
   ↓
Player → Encrypt answer → Submit
   ↓
MPC → Compare encrypted → Return result
   ↓
Contract → Update score → Award winner
```

**🔒 Zero plaintext exposure!**

---

## Next Steps

1. ✅ Đọc [ENCRYPTION_GUIDE.md](./ENCRYPTION_GUIDE.md) để hiểu chi tiết
2. ✅ Xem [tests/k_3_hoot_program_arcium.ts](../tests/k_3_hoot_program_arcium.ts) cho full examples
3. ✅ Thử modify [examples/encryption-demo.ts](../examples/encryption-demo.ts)
4. ✅ Build quiz game của riêng bạn!

---

## Cần help?

- 📖 [Arcium Docs](https://docs.arcium.com)
- 💬 [Arcium Discord](https://discord.gg/arcium)
- 🐛 Issues: Create issue trên GitHub

**Happy encrypting! 🔐**

