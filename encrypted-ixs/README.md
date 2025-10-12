# Simple Quiz Validation with Arcium MPC

This is a simplified implementation focusing only on **encrypting quiz answers** and **validating them** using Arcium's Multi-Party Computation (MPC).

## Architecture

### What This Does
1. **Encrypt** both the user's answer and the correct answer
2. **Send** encrypted data to Arcium MPC cluster
3. **Compare** answers inside the MPC (computation on encrypted data)
4. **Return** plaintext result: `true` (correct) or `false` (incorrect)

### What This Doesn't Do
- ❌ No complex topic management
- ❌ No data storage on-chain
- ❌ No quiz creation/management
- ✅ Just pure answer validation with privacy

## Circuits

### 1. `validate_answer` - Simple Multiple Choice
```rust
pub struct QuizAnswer {
    user_answer: u8,      // 0=A, 1=B, 2=C, 3=D
    correct_answer: u8,   // 0=A, 1=B, 2=C, 3=D
}
```

**Use case**: Standard multiple-choice quiz (A, B, C, D)

### 2. `validate_text_answer` - Text-based Answers
```rust
pub struct TextAnswer {
    user_answer: [u8; 32],
    correct_answer: [u8; 32],
}
```

**Use case**: Short text answers (up to 32 characters)

## How It Works

### Step 1: Prepare Inputs (TypeScript)
```typescript
// Example: User chose "B" (1), correct answer is "C" (2)
const userAnswer = BigInt(1);
const correctAnswer = BigInt(2);
const plaintext = [userAnswer, correctAnswer];
```

### Step 2: Encrypt Inputs
```typescript
// Get MXE public key
const mxePublicKey = await getMXEPublicKeyWithRetry(provider, programId);

// Generate keys
const privateKey = x25519.utils.randomSecretKey();
const publicKey = x25519.getPublicKey(privateKey);
const nonce = randomBytes(16);

// Create shared secret
const sharedSecret = x25519.getSharedSecret(privateKey, mxePublicKey);

// Encrypt
const cipher = new RescueCipher(sharedSecret);
const ciphertext = cipher.encrypt(plaintext, nonce);
```

### Step 3: Send to MPC and Get Result
```typescript
const isCorrect = await program.methods
  .validateAnswer(ciphertext, nonce, publicKey)
  .accounts({ /* ... */ })
  .rpc();

console.log(isCorrect ? "✅ Correct!" : "❌ Wrong!");
```

## Privacy Benefits

🔒 **User's answer stays encrypted** - Never exposed on-chain  
🔒 **Correct answer stays encrypted** - Quiz creator's secret is safe  
✅ **Only the result is revealed** - True/false comes out in plaintext  

## Compilation

```bash
# Build the circuits
cargo build-sbf

# Or use Arcium CLI
arcium build
```

## Example Usage

See `/examples/simple-quiz-validation.ts` for complete working examples.

## Key Differences from Original

| Original | Simplified |
|----------|-----------|
| Complex quiz encryption/decryption | Direct answer comparison |
| Topic management | No topics needed |
| 64-byte data structures | Simple u8 or [u8; 32] |
| Manual encryption logic | Arcium handles encryption |
| Multiple circuits for workflow | 2 simple validation circuits |

## Why This Approach?

Following Arcium's recommended pattern:
- ✅ Simple input structs
- ✅ Use `Enc<Shared, T>` for encrypted inputs
- ✅ Use `.reveal()` for plaintext outputs
- ✅ Let MPC handle the computation
- ✅ No manual encryption/decryption logic in circuits

