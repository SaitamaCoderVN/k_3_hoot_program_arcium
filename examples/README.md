# K3Hoot Arcium Program Examples

## Overview

Program này đã được đơn giản hóa để tập trung vào việc sử dụng Arcium để mã hóa và xác thực đáp án.

## Workflow

```
1. Create Answer Account (với encrypted answer)
   ↓
2. Create Reward Pool (với SOL rewards)
   ↓
3. Validate Answer (qua Arcium) → Set Winner nếu đúng
   ↓
4. Claim Reward (Winner nhận SOL)
```

## Available Example

### `simple-demo.ts`

Demo đơn giản cho toàn bộ workflow trên devnet.

**Chạy:**
```bash
# Build program trước
anchor build

# Chạy demo (sẽ tạo accounts mới mỗi lần)
ANCHOR_WALLET=~/.config/solana/id.json npx ts-node examples/simple-demo.ts
```

**Configuration:**

Demo có 2 modes:

1. **Unique Mode (Default)** - Tạo accounts mới mỗi lần chạy
   ```typescript
   const USE_UNIQUE_ID = true;
   ```
   - ✅ Không bao giờ gặp lỗi "account already exists"
   - ✅ Tốt cho testing nhiều lần
   - ❌ Tốn SOL cho rent của nhiều accounts

2. **Reuse Mode** - Dùng lại accounts đã tạo
   ```typescript
   const USE_UNIQUE_ID = false;
   ```
   - ✅ Tiết kiệm SOL
   - ✅ Dùng lại data đã có
   - ℹ️  Sẽ skip nếu account đã tồn tại

**Yêu cầu:**
- Wallet có ít nhất 0.5 SOL trên devnet
- Đã cấu hình Anchor.toml với devnet
- Đã build program

**Demo này sẽ:**
1. ✅ Tạo Answer Account với encrypted correct answer
2. ✅ Tạo Reward Pool với 0.1 SOL
3. ✅ Hiển thị trạng thái hiện tại
4. ℹ️  Hướng dẫn các bước tiếp theo (Arcium validation)

## Testing

### Run Tests

```bash
# Test trên localnet
anchor test

# Test trên devnet (cần cấu hình wallet)
anchor test --provider.cluster devnet
```

### Test Coverage

- ✅ Create Answer Account
- ✅ Create Reward Pool
- ✅ Verify account structure
- ⏸️ Arcium validation (requires MXE infrastructure)
- ⏸️ Claim rewards (requires winner to be set)

## Program Functions

### Setup Functions

1. **`create_answer_account`**
   - Tạo account lưu encrypted correct answer
   - Params: quiz_id, question_id, topic_id, encrypted_answer, nonce
   - Seeds: `["answer", quiz_id, question_id, topic_id]`

2. **`create_reward_pool`**
   - Tạo pool chứa SOL rewards
   - Params: quiz_id, reward_amount
   - Seeds: `["reward_pool", quiz_id]`
   - Transfer SOL vào pool

### Arcium Functions

3. **`init_validate_answer_comp_def`**
   - Initialize Arcium computation definition
   - Chỉ cần chạy 1 lần

4. **`validate_answer_onchain`**
   - Submit user answer để Arcium validate
   - Params: computation_offset, user_answer, quiz_id, question_id, topic_id
   - Arcium callback sẽ set winner nếu đáp án đúng

### Claim Functions

5. **`claim_reward`**
   - Winner claim SOL từ reward pool
   - Chỉ winner mới có thể claim
   - Chỉ claim được 1 lần

## PDA Structure

```typescript
// Answer Account
seeds: ["answer", quiz_id_bytes, question_id_bytes, topic_id_bytes]

// Reward Pool  
seeds: ["reward_pool", quiz_id_bytes]
```

## Integration với Arcium

### Prerequisites

1. Arcium MXE node đang chạy
2. Computation definition đã được init
3. Circuit code đã được deploy

### Validation Flow

```typescript
// 1. User submit answer
await program.methods
  .validateAnswerOnchain(
    computationOffset,
    "user_answer",
    quizId,
    questionId, 
    topicId
  )
  .accounts({ ... })
  .rpc();

// 2. Arcium processes validation off-chain

// 3. Callback sets winner if correct
// validate_answer_callback được gọi tự động
// → reward_pool.winner = user_pubkey (nếu đúng)

// 4. Winner claims reward
await program.methods
  .claimReward()
  .accounts({
    rewardPool,
    claimer: winner.publicKey,
  })
  .signers([winner])
  .rpc();
```

## Troubleshooting

### Error: "Insufficient balance"
```bash
solana airdrop 1 <YOUR_WALLET> --url devnet
```

### Error: "Account already exists"
- Thay đổi quiz_id, question_id, hoặc topic_id để tạo account mới

### Error: "Arcium cluster not set"
- Cần setup Arcium MXE infrastructure trước
- Xem Arcium docs: https://docs.arcium.com

## Notes

- Program đã loại bỏ tất cả logic liên quan đến Topic và Quiz management
- Focus 100% vào Arcium encryption và validation
- IDs (quiz_id, question_id, topic_id) chỉ dùng để tạo unique PDAs
- Không cần load data từ blockchain, giảm latency

## Support

- Arcium Docs: https://docs.arcium.com
- Anchor Docs: https://www.anchor-lang.com
- Solana Docs: https://docs.solana.com

