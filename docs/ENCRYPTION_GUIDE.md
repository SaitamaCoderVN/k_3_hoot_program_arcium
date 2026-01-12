# 🔐 Arcium Encryption Guide for K3Hoot Quiz

## Tổng quan

K3Hoot sử dụng **Arcium MPC (Multi-Party Computation)** để validate câu trả lời quiz một cách bảo mật, không ai có thể thấy được:
- Đáp án đúng của câu hỏi
- Câu trả lời của người chơi
- Chỉ có kết quả đúng/sai được công khai

## Cách hoạt động

### 1. Encryption Flow

```
┌─────────────────────────────────────────────────────────────┐
│                    QUIZ CREATOR                             │
│  1. Tạo câu hỏi với đáp án đúng (A/B/C/D)                  │
│  2. Encrypt đáp án với x25519 + RescueCipher               │
│  3. Lưu ciphertext lên blockchain                           │
│                                                              │
│  ❌ Không ai thấy được đáp án đúng (kể cả creator!)        │
└─────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────┐
│                      PLAYER                                  │
│  1. Chọn câu trả lời (A/B/C/D)                              │
│  2. Encrypt câu trả lời với x25519 + RescueCipher          │
│  3. Submit ciphertext lên blockchain                         │
│                                                              │
│  ❌ Không ai thấy được câu trả lời của player!             │
└─────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────┐
│               ARCIUM MPC CLUSTER                             │
│  1. Nhận 2 ciphertexts (answer vs correct_answer)          │
│  2. So sánh trong encrypted space                           │
│  3. Return kết quả: true/false                              │
│                                                              │
│  ✅ Privacy preserved! MPC không reveal plaintext           │
└─────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────┐
│               SMART CONTRACT                                 │
│  1. Nhận callback từ MPC với result                         │
│  2. Update correct_answers_count nếu đúng                   │
│  3. Set winner nếu trả lời đúng hết                         │
│  4. Player có thể claim reward                               │
└─────────────────────────────────────────────────────────────┘
```

---

## Chi tiết Implementation

### A. Setup Encryption Context

```typescript
import {
  createEncryptionContext,
  encryptQuizAnswer,
} from "./tests/utils/arcium-encryption";

// Tạo encryption context (x25519 key exchange với MXE cluster)
const ctx = await createEncryptionContext(provider, program.programId);

console.log("✅ Encryption ready");
```

**Điều gì xảy ra bên trong?**

1. Fetch MXE cluster's x25519 public key từ blockchain
2. Generate random x25519 keypair cho bạn
3. Tính shared secret: `ECDH(yourPrivateKey, mxePublicKey)`
4. Initialize RescueCipher với shared secret
5. Return context để encrypt/decrypt

---

### B. Encrypt Quiz Answer (Creator Side)

```typescript
// Đáp án đúng là "B" (index = 1)
const correctAnswer = 1; // A=0, B=1, C=2, D=3

// Encrypt answer
const encrypted = encryptQuizAnswer(ctx, correctAnswer);

// Lưu lên blockchain
await program.methods
  .addEncryptedQuestionBlock(
    questionIndex,              // Câu hỏi số mấy
    encrypted.ciphertext,       // [u8; 32] encrypted data
    encrypted.publicKey,        // [u8; 32] your x25519 pubkey
    encrypted.nonce             // u128 random nonce
  )
  .accounts({
    questionBlock: questionBlockPda,
    quizSet: quizSetPda,
    authority: creator.publicKey,
  })
  .rpc();

console.log("✅ Encrypted answer stored on-chain");
```

**Lưu ý:**
- Ciphertext là `[u8; 32]` được pad từ RescueCipher output
- Public key cần để MPC decrypt
- Nonce cần để decrypt (random 16 bytes → u128)

---

### C. Encrypt User Answer (Player Side)

```typescript
// User chọn câu trả lời "C" (index = 2)
const userAnswer = 2;

// Encrypt answer (same process)
const userEncrypted = encryptQuizAnswer(ctx, userAnswer);

// Submit to validate
await program.methods
  .validateAnswerOnchain(
    computationOffset,          // Unique computation ID
    userEncrypted.ciphertext,   // User's encrypted answer
    userEncrypted.publicKey,    // User's x25519 pubkey
    userEncrypted.nonce,        // User's nonce
    questionIndex               // Which question
  )
  .accounts({
    payer: player.publicKey,
    questionBlock: questionBlockPda,
    quizSet: quizSetPda,
    // ... other Arcium accounts
  })
  .rpc();

console.log("✅ Answer submitted, waiting for MPC validation...");
```

---

### D. MPC Validation (Automatic)

**Trong Rust program (`lib.rs`):**

```rust
pub fn validate_answer_onchain(
    ctx: Context<ValidateAnswerOnchain>,
    computation_offset: u64,
    encrypted_user_answer: [u8; 32],
    pub_key: [u8; 32],
    nonce: u128,
    question_index: u8,
) -> Result<()> {
    // Build arguments for MPC computation
    let args = vec![
        Argument::ArcisPubkey(pub_key),           // Shared for all encrypted inputs
        Argument::PlaintextU128(nonce),            // Nonce
        Argument::EncryptedU8(encrypted_user_answer),      // User's answer
        Argument::EncryptedU8(question_block.encrypted_correct_answer), // Correct answer
    ];

    // Queue MPC computation
    queue_computation(
        ctx.accounts,
        computation_offset,
        args,
        None,
        vec![ValidateAnswerCallback::callback_ix(&[...])],
    )?;

    Ok(())
}
```

**Trong encrypted instruction (`build/validate_answer.ts`):**

```typescript
#[encrypted]
mod circuits {
    pub struct InputValues {
        user_answer: u8,
        correct_answer: u8,
    }

    #[instruction]
    pub fn validate_answer(input_ctxt: Enc<Shared, InputValues>) -> bool {
        let input = input_ctxt.to_arcis();
        
        // So sánh trong encrypted space!
        let is_correct = input.user_answer == input.correct_answer;
        
        // Chỉ reveal kết quả true/false
        is_correct.reveal()
    }
}
```

---

### E. Callback Handler

```rust
#[arcium_callback(encrypted_ix = "validate_answer")]
pub fn validate_answer_callback(
    ctx: Context<ValidateAnswerCallback>,
    output: ComputationOutputs<ValidateAnswerOutput>,
) -> Result<()> {
    // Extract result
    let is_correct = match output {
        ComputationOutputs::Success(ValidateAnswerOutput { field_0 }) => field_0,
        ComputationOutputs::Failure => return Err(ErrorCode::AbortedComputation.into()),
    };

    // Update state nếu đúng
    if is_correct {
        ctx.accounts.quiz_set.correct_answers_count += 1;
        
        // Check if won
        if ctx.accounts.quiz_set.correct_answers_count >= ctx.accounts.quiz_set.question_count {
            ctx.accounts.quiz_set.winner = Some(ctx.accounts.user.key());
        }
    }

    Ok(())
}
```

---

## Code Examples

### Example 1: Tạo Quiz với 3 câu hỏi

```typescript
import { createEncryptionContext, encryptQuizAnswer } from "./tests/utils/arcium-encryption";

// Setup
const ctx = await createEncryptionContext(provider, program.programId);

// Create quiz
await program.methods
  .createQuizSet("Solana Quiz", 3, uniqueId, rewardAmount)
  .accounts({ quizSet: quizPda, authority: creator.publicKey })
  .rpc();

// Encrypt và add 3 questions
const correctAnswers = [1, 2, 0]; // B, C, A

for (let i = 0; i < 3; i++) {
  const encrypted = encryptQuizAnswer(ctx, correctAnswers[i]);
  
  await program.methods
    .addEncryptedQuestionBlock(
      i + 1,
      encrypted.ciphertext,
      encrypted.publicKey,
      encrypted.nonce
    )
    .accounts({
      questionBlock: questionBlockPda,
      quizSet: quizPda,
      authority: creator.publicKey,
    })
    .rpc();
  
  console.log(`✅ Question ${i + 1} encrypted`);
}
```

---

### Example 2: Player trả lời và validate

```typescript
// Player encrypts their answer
const userAnswer = 1; // Chọn "B"
const userEncrypted = encryptQuizAnswer(ctx, userAnswer);

// Submit for validation
const tx = await program.methods
  .validateAnswerOnchain(
    computationOffset,
    userEncrypted.ciphertext,
    userEncrypted.publicKey,
    userEncrypted.nonce,
    questionIndex
  )
  .accounts({
    payer: player.publicKey,
    questionBlock: questionBlockPda,
    quizSet: quizPda,
    // Arcium accounts...
  })
  .rpc();

// Wait for MPC finalization
await awaitComputationFinalization(provider, computationOffset, program.programId);

// Check result
const quizState = await program.account.quizSet.fetch(quizPda);
console.log(`Correct answers: ${quizState.correctAnswersCount}`);
```

---

## Utilities Reference

### `createEncryptionContext(provider, programId)`

Tạo encryption context với x25519 key exchange.

**Returns:** `EncryptionContext`

---

### `encryptQuizAnswer(ctx, answerIndex)`

Encrypt câu trả lời (0-3 for A/B/C/D).

**Parameters:**
- `ctx`: Encryption context
- `answerIndex`: 0=A, 1=B, 2=C, 3=D

**Returns:** `EncryptedData { ciphertext, publicKey, nonce, nonceBytes }`

---

### `decryptValues(ctx, ciphertext, nonce)`

Decrypt ciphertext (for testing only).

**Note:** Trong production, MPC sẽ decrypt, bạn không cần function này.

---

### `padTo32Bytes(data)`

Pad data to 32 bytes (required by Solana program).

---

### `answerToLetter(index)` / `letterToAnswer(letter)`

Convert giữa answer index (0-3) và letter (A-D).

```typescript
answerToLetter(0)  // "A"
answerToLetter(1)  // "B"
letterToAnswer("C")  // 2
```

---

## Security Best Practices

### ✅ DO

1. **Always generate new nonce** cho mỗi encryption
2. **Never reuse encryption context** cho sensitive data
3. **Validate answer range** (0-3) before encrypting
4. **Use getMXEPublicKey** từ chain, fallback to hardcoded
5. **Store ciphertext safely** on-chain only

### ❌ DON'T

1. ❌ **Don't expose private keys** client-side
2. ❌ **Don't reuse nonces** - breaks security!
3. ❌ **Don't store plaintext answers** on-chain
4. ❌ **Don't trust client** - always validate in MPC
5. ❌ **Don't skip MPC validation** - that's the whole point!

---

## Testing

### Run encryption demo:

```bash
ts-node examples/encryption-demo.ts
```

### Run full test suite:

```bash
yarn test
```

### Expected output:

```
✅ Computation definition initialized
✅ Quiz created with encrypted answers
✅ Answer validation queued
⏳ Waiting for MPC computation...
✅ Computation finalized
   Correct answers: 1/3
```

---

## Troubleshooting

### Problem: MXE public key fetch fails

**Solution:** Code tự động fallback về hardcoded devnet key.

---

### Problem: Encryption fails with "Invalid answer"

**Solution:** Answer phải là 0-3 (A/B/C/D).

---

### Problem: MPC computation aborted

**Solution:** 
- Check cluster is running (devnet: offset 1078779259)
- Verify encrypted data format correct
- Check computation definition initialized

---

## Resources

- 📖 [Arcium Docs](https://docs.arcium.com)
- 🔗 [Arcium GitHub](https://github.com/arcium-hq)
- 💬 [Arcium Discord](https://discord.gg/arcium)
- 🧪 [Test File](../tests/k_3_hoot_program_arcium.ts)
- 🛠️ [Encryption Utils](../tests/utils/arcium-encryption.ts)

---

## Tóm tắt

K3Hoot sử dụng Arcium MPC để:

1. ✅ **Privacy**: Đáp án và câu trả lời được encrypt hoàn toàn
2. ✅ **Trust**: MPC so sánh trong encrypted space
3. ✅ **Transparency**: Kết quả public, process verifiable
4. ✅ **Security**: x25519 + RescueCipher industry standard

**Zero-knowledge quiz validation on Solana! 🎉**

