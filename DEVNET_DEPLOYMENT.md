# 🚀 K3Hoot Devnet Deployment Guide

Hướng dẫn deploy và test K3Hoot Quiz Program trên Solana Devnet.

---

## 📋 Yêu cầu

### 1. Cài đặt Dependencies

```bash
# Solana CLI
solana --version  # Should be >= 1.18.0

# Anchor CLI
anchor --version  # Should be >= 0.31.0

# Arcium CLI
arcium --version  # Should be >= 0.3.0

# Node.js & Yarn
node --version   # Should be >= 18.0.0
yarn --version
```

### 2. Cấu hình Solana

```bash
# Switch to devnet
solana config set --url https://api.devnet.solana.com

# Check your wallet
solana address

# Check balance (cần ít nhất 2-3 SOL cho deployment)
solana balance

# Request airdrop nếu thiếu SOL
solana airdrop 2
```

---

## 🔧 Build & Deploy

### Cách 1: Sử dụng Script Tự Động (Recommended)

```bash
# Build, deploy và test tất cả trong một lệnh
yarn deploy:devnet
```

Script sẽ:
- ✅ Check Solana config
- ✅ Verify balance
- ✅ Build program với Arcium
- ✅ Deploy lên devnet
- ✅ Run tests
- ✅ Show summary với program ID

### Cách 2: Manual Deployment

```bash
# Step 1: Build program
arcium build

# Step 2: Deploy
solana program deploy target/deploy/k_3_hoot_program_arcium.so \
  --program-id target/deploy/k_3_hoot_program_arcium-keypair.json

# Step 3: Run tests
yarn test:devnet
```

---

## 🧪 Testing

### Test Suite cho Devnet

Có 2 test suites:

#### 1. **devnet-test.ts** - Tests không cần MPC
```bash
yarn test:devnet
```

Tests bao gồm:
- ✅ Create quiz with reward pool
- ✅ Add encrypted question blocks (mock)
- ✅ Initialize player accounts
- ✅ Update player scores manually
- ✅ Verify game state
- ✅ Check vault balances

#### 2. **k_3_hoot_program_arcium.ts** - Full MPC tests
```bash
# Requires Arcium localnet infrastructure
arcium test
```

Tests bao gồm:
- ✅ Initialize Arcium computation definition
- ✅ Real encryption with RescueCipher
- ✅ MPC answer validation
- ✅ Callback handling
- ✅ Reward claiming

---

## 📊 Verification

### 1. Check Program Deployed

```bash
# Get program ID
PROGRAM_ID=$(solana address -k target/deploy/k_3_hoot_program_arcium-keypair.json)

# View on Solana Explorer
echo "https://explorer.solana.com/address/$PROGRAM_ID?cluster=devnet"

# Check program info
solana program show $PROGRAM_ID
```

### 2. Check Test Accounts

Sau khi chạy tests, bạn có thể verify các accounts:

```bash
# View quiz account
solana account <QUIZ_PDA> --output json-compact

# View player answer accounts
solana account <PLAYER_ANSWER_PDA> --output json-compact

# View vault balance
solana balance <VAULT_PDA>
```

---

## 🎮 Sử dụng Program

### Create Quiz

```typescript
import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { K3HootProgramArcium } from "./target/types/k_3_hoot_program_arcium";

const program = anchor.workspace.K3HootProgramArcium as Program<K3HootProgramArcium>;

// Create quiz
const uniqueId = 1; // Unique ID for this quiz
const [quizPda] = PublicKey.findProgramAddressSync(
  [Buffer.from("quiz_set"), authority.toBuffer(), Buffer.from([uniqueId])],
  program.programId
);

const [vaultPda] = PublicKey.findProgramAddressSync(
  [Buffer.from("vault"), quizPda.toBuffer()],
  program.programId
);

await program.methods
  .createQuizSet(
    "My Quiz",           // name
    5,                   // question count
    uniqueId,            // unique ID
    new BN(0.1 * LAMPORTS_PER_SOL) // reward amount
  )
  .accountsPartial({
    quizSet: quizPda,
    vault: vaultPda,
    authority: authority,
    systemProgram: SystemProgram.programId,
  })
  .rpc();
```

### Add Questions

```typescript
// Add encrypted question
const questionIndex = 1;
const [questionBlockPda] = PublicKey.findProgramAddressSync(
  [Buffer.from("question_block"), quizPda.toBuffer(), Buffer.from([questionIndex])],
  program.programId
);

// Mock encrypted data for devnet (without MPC)
const mockEncryptedAnswer = Array(32).fill(0).map((_, i) => i);
const mockPubkey = Array(32).fill(0);
const mockNonce = new BN(12345);

await program.methods
  .addEncryptedQuestionBlock(
    questionIndex,
    mockEncryptedAnswer,
    mockPubkey,
    mockNonce
  )
  .accountsPartial({
    questionBlock: questionBlockPda,
    quizSet: quizPda,
    authority: authority,
    systemProgram: SystemProgram.programId,
  })
  .rpc();
```

### Initialize Player

```typescript
const [playerAnswerPda] = PublicKey.findProgramAddressSync(
  [Buffer.from("player_answer"), quizPda.toBuffer(), player.toBuffer()],
  program.programId
);

await program.methods
  .initPlayerAnswer()
  .accountsPartial({
    playerAnswer: playerAnswerPda,
    quizSet: quizPda,
    player: player,
    systemProgram: SystemProgram.programId,
  })
  .signers([playerKeypair])
  .rpc();
```

### Update Score (Manual for Devnet)

```typescript
await program.methods
  .updatePlayerScore(
    questionIndex,  // which question
    true           // is correct?
  )
  .accountsPartial({
    quizSet: quizPda,
    playerAnswer: playerAnswerPda,
    player: player,
    updater: authority,
  })
  .rpc();
```

---

## 🔐 Arcium MPC Features

### Devnet vs Localnet

| Feature | Devnet | Localnet (arcium test) |
|---------|--------|------------------------|
| Quiz Creation | ✅ | ✅ |
| Question Storage | ✅ | ✅ |
| Player Management | ✅ | ✅ |
| Manual Score Updates | ✅ | ✅ |
| **Real MPC Validation** | ❌ Needs MXE | ✅ |
| **Encrypted Answer Comparison** | ❌ Needs MXE | ✅ |
| **Callback Handling** | ❌ Needs MXE | ✅ |
| Reward Claiming | ✅ | ✅ |

### Để sử dụng Full MPC trên Devnet

Bạn cần:

1. **Contact Arcium Team** để initialize MXE account cho program của bạn
2. **Deploy Arcium Cluster** lên devnet (requires Arcium infrastructure)
3. **Initialize Computation Definition** với MXE account

Hoặc:

**Use Arcium Localnet for testing:**

```bash
# Run full MPC tests with Arcium localnet
arcium test

# This will:
# - Start local Arcium cluster
# - Initialize MXE accounts
# - Run all tests including MPC validation
```

---

## 📝 Program Information

### Program ID

```bash
# Check current program ID
grep "declare_id" programs/k_3_hoot_program_arcium/src/lib.rs
```

Hiện tại: `24MqGK5Ei8aKG6fCK8Ym36cHy1UvYD3zicRHWaEpekz4`

### Accounts Structure

#### QuizSet
- **Size**: ~198 bytes
- **Seeds**: `["quiz_set", authority, unique_id]`
- **Fields**:
  - `authority`: Pubkey (32 bytes)
  - `name`: String (100 bytes max)
  - `question_count`: u8
  - `reward_amount`: u64
  - `is_initialized`: bool
  - `is_reward_claimed`: bool
  - `winner`: Option<Pubkey>
  - `correct_answers_count`: u8
  - `unique_id`: u8

#### QuestionBlock
- **Size**: ~132 bytes
- **Seeds**: `["question_block", quiz_set, question_index]`
- **Fields**:
  - `quiz_set`: Pubkey (32 bytes)
  - `question_index`: u32
  - `encrypted_correct_answer`: [u8; 32]
  - `arcium_pubkey`: [u8; 32]
  - `nonce`: u128
  - `created_at`: i64

#### PlayerAnswer
- **Size**: ~89 bytes
- **Seeds**: `["player_answer", quiz_set, player]`
- **Fields**:
  - `quiz_set`: Pubkey (32 bytes)
  - `player`: Pubkey (32 bytes)
  - `total_score`: u64
  - `correct_count`: u8
  - `last_updated`: i64

#### Vault
- **Seeds**: `["vault", quiz_set]`
- **Purpose**: Hold SOL rewards for winners

---

## 🐛 Troubleshooting

### Issue: "DeclaredProgramIdMismatch"

**Solution:**
```bash
# Get actual program ID
PROGRAM_ID=$(solana address -k target/deploy/k_3_hoot_program_arcium-keypair.json)

# Update lib.rs
# Change: declare_id!("OLD_ID");
# To:     declare_id!("$PROGRAM_ID");

# Update Anchor.toml
# [programs.devnet]
# k_3_hoot_program_arcium = "$PROGRAM_ID"

# Rebuild
arcium build
```

### Issue: "AccountNotInitialized for mxe_account"

**Expected for devnet!** MPC features require Arcium infrastructure.

**Solutions:**
1. Use `yarn test:devnet` (skips MPC tests)
2. Use `arcium test` on localnet (includes MPC)
3. Contact Arcium to initialize MXE on your devnet cluster

### Issue: "Insufficient funds"

**Solution:**
```bash
# Request airdrop
solana airdrop 2

# Check balance
solana balance
```

### Issue: Stack overflow during build

**Already fixed!** We use `Box<Account<>>` for large accounts.

If you see this again:
```bash
# Clean and rebuild
anchor clean
arcium build
```

---

## 📈 Cost Estimates (Devnet)

| Operation | Approximate Cost |
|-----------|-----------------|
| Deploy Program | ~2-3 SOL (one-time) |
| Create Quiz | ~0.002 SOL |
| Add Question | ~0.002 SOL per question |
| Init Player | ~0.002 SOL |
| Update Score | ~0.0005 SOL |
| Claim Reward | ~0.0005 SOL |
| **MPC Validation** | ~0.005 SOL (with Arcium) |

**Note**: Costs on mainnet will be similar but may vary based on network congestion.

---

## 🔗 Useful Links

- **Solana Explorer (Devnet)**: https://explorer.solana.com/?cluster=devnet
- **Arcium Documentation**: https://docs.arcium.com
- **Anchor Documentation**: https://www.anchor-lang.com
- **Solana Program Library**: https://spl.solana.com

---

## 📞 Support

### Questions?

1. **Solana/Anchor Issues**: https://discord.gg/solana
2. **Arcium MPC Issues**: https://discord.gg/arcium
3. **Project Issues**: Create GitHub issue

### Common Commands Cheatsheet

```bash
# Build
arcium build

# Deploy
yarn deploy:devnet

# Test (devnet)
yarn test:devnet

# Test (full MPC on localnet)
arcium test

# Check program
solana program show $(solana address -k target/deploy/k_3_hoot_program_arcium-keypair.json)

# View logs
solana logs $(solana address -k target/deploy/k_3_hoot_program_arcium-keypair.json)

# Clean
anchor clean
```

---

## 🎉 Success Checklist

- [ ] Solana CLI configured for devnet
- [ ] Wallet has sufficient SOL (2+ SOL)
- [ ] Program builds successfully (`arcium build`)
- [ ] Program deployed to devnet
- [ ] Basic tests pass (`yarn test:devnet`)
- [ ] Can create quiz on devnet
- [ ] Can initialize players
- [ ] Can update scores
- [ ] Vault receives SOL correctly

**Optional (for full MPC):**
- [ ] Arcium localnet tests pass (`arcium test`)
- [ ] MXE account initialized on devnet
- [ ] Real encrypted answer validation works

---

Made with ❤️ for the Solana & Arcium ecosystem
