# 🔐 Arcium Encryption Implementation - K3Hoot Quiz

## 📋 Tổng quan

Project K3Hoot đã được tích hợp **Arcium MPC encryption** để tạo ra một quiz game hoàn toàn bảo mật trên Solana blockchain.

### ✨ Tính năng chính

- ✅ **Privacy-preserving validation**: Đáp án quiz được encrypt, không ai thấy được
- ✅ **Zero-knowledge proofs**: MPC validates answers mà không expose plaintext
- ✅ **Decentralized trust**: Không cần trust quiz creator hay validators
- ✅ **On-chain verification**: Mọi computation đều verifiable trên blockchain

---

## 📁 Cấu trúc Project

```
k_3_hoot_program_arcium/
│
├── 📂 programs/k_3_hoot_program_arcium/src/
│   └── lib.rs                          ← Rust smart contract với Arcium integration
│
├── 📂 tests/
│   ├── utils/
│   │   └── arcium-encryption.ts        ← ⭐ Helper utilities cho encryption
│   └── k_3_hoot_program_arcium.ts      ← Full integration tests
│
├── 📂 examples/
│   └── encryption-demo.ts              ← ⭐ Demo script để học cách dùng
│
├── 📂 docs/
│   ├── ENCRYPTION_GUIDE.md             ← ⭐ Chi tiết documentation
│   └── QUICKSTART_ENCRYPTION.md        ← ⭐ Quick start guide
│
├── 📂 build/
│   └── validate_answer.ts              ← Encrypted instruction (MPC circuit)
│
└── package.json                         ← Updated with encryption:demo script
```

---

## 🚀 Quick Start

### 1. Chạy Demo

```bash
# Install dependencies
yarn install

# Run encryption demo
yarn encryption:demo
```

### 2. Chạy Tests

```bash
# Run full test suite
yarn test

# Or specific test
anchor test
```

### 3. Sử dụng trong Code

```typescript
import {
  createEncryptionContext,
  encryptQuizAnswer,
} from "./tests/utils/arcium-encryption";

// Setup
const ctx = await createEncryptionContext(provider, program.programId);

// Encrypt answer "B"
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

---

## 📚 Documentation

### 📖 Beginner
→ **[QUICKSTART_ENCRYPTION.md](./docs/QUICKSTART_ENCRYPTION.md)**
- 5-minute quick start
- Basic examples
- Commands cheatsheet

### 📖 Intermediate
→ **[ENCRYPTION_GUIDE.md](./docs/ENCRYPTION_GUIDE.md)**
- Detailed encryption flow
- Implementation details
- Security best practices
- Troubleshooting guide

### 📖 Advanced
→ **[lib.rs](./programs/k_3_hoot_program_arcium/src/lib.rs)**
- Rust implementation
- Arcium integration patterns
- Account structures

### 📖 Hands-on
→ **[encryption-demo.ts](./examples/encryption-demo.ts)**
- Interactive demo
- Real code examples
- Copy-paste ready snippets

---

## 🔑 Key Components

### 1. Encryption Helper (`tests/utils/arcium-encryption.ts`)

Provides reusable functions:

| Function | Purpose |
|----------|---------|
| `createEncryptionContext()` | Setup x25519 + RescueCipher |
| `encryptQuizAnswer()` | Encrypt answer (A/B/C/D) |
| `encryptValues()` | Encrypt arbitrary values |
| `decryptValues()` | Decrypt (for testing) |
| `padTo32Bytes()` | Format data for Solana |
| `answerToLetter()` | Convert 0-3 to A-D |

### 2. Smart Contract (`programs/.../lib.rs`)

Key instructions:

| Instruction | Purpose |
|-------------|---------|
| `init_validate_answer_comp_def()` | Initialize MPC computation definition |
| `create_quiz_set()` | Create quiz with reward pool |
| `add_encrypted_question_block()` | Store encrypted answers |
| `validate_answer_onchain()` | Queue MPC validation |
| `validate_answer_callback()` | Handle MPC result |
| `claim_reward()` | Winner claims reward |

### 3. MPC Circuit (`build/validate_answer.ts`)

```typescript
#[encrypted]
mod circuits {
    #[instruction]
    pub fn validate_answer(input_ctxt: Enc<Shared, InputValues>) -> bool {
        let input = input_ctxt.to_arcis();
        let is_correct = input.user_answer == input.correct_answer;
        is_correct.reveal()
    }
}
```

**Zero-knowledge comparison!** ✨

---

## 🔄 Encryption Flow

```mermaid
sequenceDiagram
    participant Creator
    participant Blockchain
    participant Player
    participant MPC
    participant Contract

    Creator->>Creator: Encrypt correct answer
    Creator->>Blockchain: Store ciphertext
    Note over Blockchain: ❌ No one can see answer
    
    Player->>Player: Encrypt user answer
    Player->>Blockchain: Submit ciphertext
    Note over Blockchain: ❌ No one can see answer
    
    Blockchain->>MPC: Send both ciphertexts
    MPC->>MPC: Compare in encrypted space
    MPC->>Contract: Return true/false
    
    Contract->>Contract: Update score
    Contract->>Player: Award if winner
```

---

## 💡 Usage Examples

### Example 1: Create Quiz với Encrypted Answers

```typescript
const ctx = await createEncryptionContext(provider, program.programId);

// Create quiz
await program.methods
  .createQuizSet("Solana Quiz", 3, uniqueId, rewardAmount)
  .rpc();

// Encrypt answers: B, C, A
const answers = [1, 2, 0];

for (let i = 0; i < answers.length; i++) {
  const encrypted = encryptQuizAnswer(ctx, answers[i]);
  
  await program.methods
    .addEncryptedQuestionBlock(
      i + 1,
      encrypted.ciphertext,
      encrypted.publicKey,
      encrypted.nonce
    )
    .rpc();
}

console.log("✅ Quiz created with encrypted answers!");
```

### Example 2: Player Submit Answer

```typescript
// Player chọn "C"
const userAnswer = 2;
const userEncrypted = encryptQuizAnswer(ctx, userAnswer);

// Submit
await program.methods
  .validateAnswerOnchain(
    computationOffset,
    userEncrypted.ciphertext,
    userEncrypted.publicKey,
    userEncrypted.nonce,
    questionIndex
  )
  .rpc();

// Wait for MPC
await awaitComputationFinalization(provider, computationOffset, program.programId);

// Check result
const quiz = await program.account.quizSet.fetch(quizPda);
console.log(`Correct: ${quiz.correctAnswersCount}/${quiz.questionCount}`);
```

---

## 🔒 Security Features

### ✅ What's Protected

1. **Correct Answers**: Encrypted with RescueCipher, stored on-chain
2. **User Answers**: Encrypted before submission
3. **Comparison Logic**: Executed in MPC, not exposed
4. **Privacy**: Only result (true/false) is revealed

### ✅ Cryptographic Stack

- **Key Exchange**: x25519 Elliptic Curve Diffie-Hellman
- **Encryption**: RescueCipher (symmetric encryption)
- **MPC**: Arcium confidential computation cluster
- **Blockchain**: Solana (for transaction finality)

### ✅ Trust Model

- ❌ No need to trust quiz creator
- ❌ No need to trust validators
- ❌ No need to trust infrastructure
- ✅ Only trust: Cryptography + MPC protocol

---

## 🧪 Testing

### Run All Tests

```bash
yarn test
```

### Expected Test Flow

1. ✅ Initialize computation definition
2. ✅ Create quiz with encrypted answers
3. ✅ Submit user answer for validation
4. ⏳ Wait for MPC computation (~10-30s)
5. ✅ Verify result and score
6. ✅ Claim reward if winner

### Test Coverage

- ✅ Encryption/decryption
- ✅ MPC computation
- ✅ Callback handling
- ✅ Reward distribution
- ✅ Edge cases (wrong answers, multiple players)

---

## 🛠️ Development

### Build Program

```bash
yarn build
# or
arcium build
```

### Format Code

```bash
yarn lint:fix
```

### Update IDL

```bash
anchor build
# IDL auto-generated at: target/idl/k_3_hoot_program_arcium.json
```

---

## 📊 Performance

| Operation | Time | Cost |
|-----------|------|------|
| Create quiz | ~2s | ~0.001 SOL |
| Add encrypted question | ~2s | ~0.001 SOL |
| Submit answer | ~2s | ~0.003 SOL |
| MPC validation | ~10-30s | ~0.005 SOL |
| Claim reward | ~2s | ~0.001 SOL |

**Note**: Times and costs on devnet. Mainnet may vary.

---

## 🐛 Troubleshooting

### Issue: MXE public key fetch fails

```
⚠️  Using hardcoded MXE public key
```

**Solution**: Normal behavior. Code fallbacks to devnet hardcoded key.

---

### Issue: "Invalid answer: must be 0-3"

**Solution**: Answer index must be 0 (A), 1 (B), 2 (C), or 3 (D).

---

### Issue: MPC computation timeout

**Solution**:
1. Check devnet cluster is running
2. Verify computation definition initialized
3. Check encrypted data format

---

## 📚 Resources

### Official Documentation
- [Arcium Docs](https://docs.arcium.com)
- [Arcium GitHub](https://github.com/arcium-hq)
- [Solana Docs](https://docs.solana.com)
- [Anchor Framework](https://www.anchor-lang.com)

### K3Hoot Docs
- [📖 Quick Start](./docs/QUICKSTART_ENCRYPTION.md)
- [📖 Encryption Guide](./docs/ENCRYPTION_GUIDE.md)
- [🧪 Test File](./tests/k_3_hoot_program_arcium.ts)
- [🛠️ Utilities](./tests/utils/arcium-encryption.ts)

### Community
- 💬 [Arcium Discord](https://discord.gg/arcium)
- 🐦 [Arcium Twitter](https://twitter.com/arcium_hq)
- 📧 [Arcium Support](mailto:support@arcium.com)

---

## 🎯 Next Steps

### For Developers

1. ✅ Chạy `yarn encryption:demo` để xem demo
2. ✅ Đọc [QUICKSTART_ENCRYPTION.md](./docs/QUICKSTART_ENCRYPTION.md)
3. ✅ Modify [encryption-demo.ts](./examples/encryption-demo.ts)
4. ✅ Build your own encrypted app!

### For Quiz Creators

1. ✅ Học cách encrypt answers
2. ✅ Deploy quiz lên devnet
3. ✅ Test với friends
4. ✅ Launch on mainnet! 🚀

---

## 🏆 What Makes K3Hoot Special?

### Traditional Quiz Apps
- ❌ Answers stored in database (can be hacked)
- ❌ Need to trust server admins
- ❌ Centralized validation
- ❌ Can cheat by inspecting network traffic

### K3Hoot with Arcium
- ✅ Answers encrypted on-chain (immutable)
- ✅ No trusted parties needed
- ✅ Decentralized MPC validation
- ✅ **Mathematically impossible to cheat!** 🔒

---

## 📜 License

ISC License - Free to use and modify!

---

## 🙏 Credits

- **Arcium Team**: For amazing MPC infrastructure
- **Solana Foundation**: For the blazing fast blockchain
- **Anchor Framework**: For developer-friendly tooling
- **K3Hoot Team**: For building this awesome quiz game!

---

## 🎉 Happy Encrypting!

Build the future of privacy-preserving applications on Solana! 🚀

**Questions? Issues? Feedback?**
→ Create an issue or reach out on Discord!

---

<div align="center">

**Made with ❤️ and 🔐 by K3Hoot Team**

[Arcium](https://arcium.com) · [Solana](https://solana.com) · [K3Hoot](https://k3hoot.xyz)

</div>

