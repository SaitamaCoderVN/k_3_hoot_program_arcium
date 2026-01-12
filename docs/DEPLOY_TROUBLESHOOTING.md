# 🐛 Deploy Troubleshooting Guide

## Lỗi: "MXE Account Already in Use"

### ❌ Lỗi bạn gặp:

```
thread 'main' panicked at ...:
called `Result::unwrap()` on an `Err` value: SolanaClientError(
  Error { request: Some(SendTransaction), kind: RpcError(
    RpcResponseError { code: -32002, message: 
      "Transaction simulation failed: Error processing Instruction 0: 
       custom program error: 0x0", 
      data: SendTransactionPreflightFailure(
        RpcSimulateTransactionResult { 
          err: Some(InstructionError(0, Custom(0))), 
          logs: Some([
            "Program BKck65TgoKRokMjQM3datB9oRwJ8rAj2jxPXvHXUvcL6 invoke [1]",
            "Program log: Instruction: InitMxe",
            "Program 11111111111111111111111111111111 invoke [2]",
            "Allocate: account Address { 
              address: HxgVGPskCXj7U6PQsxUHdrk69TWECGW53LVdcxQkp77N, 
              base: None 
            } already in use",
            "Program 11111111111111111111111111111111 failed: custom program error: 0x0"
          ])
        }
      )
    }
  )
}
```

---

## ✅ Giải thích

### Điều gì đã xảy ra?

1. ✅ **Program deploy thành công!**
   ```
   Deploy success
   Program Id: 24MqGK5Ei8aKG6fCK8Ym36cHy1UvYD3zicRHWaEpekz4
   ```

2. ❌ **MXE initialization failed**
   - Arcium tooling cố gắng initialize MXE account
   - Nhưng account `HxgVGPskCXj7U6PQsxUHdrk69TWECGW53LVdcxQkp77N` đã tồn tại
   - Lỗi: "account already in use"

### Tại sao lại xảy ra?

- **MXE account là shared resource** cho tất cả programs trên cùng cluster
- Account này được tạo một lần và reuse cho nhiều programs
- Khi bạn deploy lại hoặc deploy program mới, Arcium cố init lại → lỗi

---

## ✅ Giải pháp

### **Đây KHÔNG phải là lỗi nghiêm trọng!**

Program của bạn **đã deploy thành công** và **có thể sử dụng được**!

### Option 1: Bỏ qua lỗi (Recommended) ✅

MXE account đã tồn tại = **Ready to use!**

```bash
# Program đã deploy xong, bạn có thể:
yarn test  # Tests sẽ tự động init computation definition
```

### Option 2: Check MXE status

```bash
# Check xem MXE account có tồn tại không
ts-node scripts/check-mxe.ts

# Hoặc với program ID cụ thể
ts-node scripts/check-mxe.ts --program-id YOUR_PROGRAM_ID
```

### Option 3: Deploy với safe script

```bash
# Sử dụng safe deploy script (handles errors gracefully)
./scripts/deploy-safe.sh
```

---

## 🔍 Verify Deployment

### 1. Check Program ID

```bash
# Từ deploy output
Program Id: 24MqGK5Ei8aKG6fCK8Ym36cHy1UvYD3zicRHWaEpekz4

# Verify trên Solana Explorer
# https://explorer.solana.com/address/24MqGK5Ei8aKG6fCK8Ym36cHy1UvYD3zicRHWaEpekz4?cluster=devnet
```

### 2. Check Program Account

```bash
solana account 24MqGK5Ei8aKG6fCK8Ym36cHy1UvYD3zicRHWaEpekz4 \
  --url devnet
```

**Expected output:**
```
Public Key: 24MqGK5Ei8aKG6fCK8Ym36cHy1UvYD3zicRHWaEpekz4
Balance: X SOL
Executable: true
Owner: BPFLoaderUpgradeab1e11111111111111111111111
```

### 3. Check MXE Account

```bash
# MXE address cho program của bạn
ts-node scripts/check-mxe.ts
```

**Expected output:**
```
✅ MXE Account EXISTS
   Owner: BKck65TgoKRokMjQM3datB9oRwJ8rAj2jxPXvHXUvcL6
   Data Length: XXX bytes
   ✅ MXE x25519 Public Key: 671a55fab39f1175...
```

---

## 📝 Next Steps After Deploy

### 1. Initialize Computation Definition

```bash
# Option A: Run tests (auto-initializes)
yarn test

# Option B: Manual initialization
# (See tests/k_3_hoot_program_arcium.ts for example)
```

### 2. Verify Everything Works

```bash
# Run full test suite
yarn test

# Expected flow:
# ✅ Initialize computation definition
# ✅ Create quiz with encrypted answers
# ✅ Submit answer for validation
# ✅ Wait for MPC computation
# ✅ Verify result
```

---

## 🛠️ Common Issues & Solutions

### Issue 1: "Program not found"

**Solution:**
```bash
# Verify program ID
solana account YOUR_PROGRAM_ID --url devnet

# Check Anchor.toml matches
cat Anchor.toml | grep program
```

---

### Issue 2: "MXE account not found"

**Solution:**
- MXE account được tạo tự động khi first deploy
- Nếu không có, có thể cần init manually (rare case)
- Check với: `ts-node scripts/check-mxe.ts`

---

### Issue 3: "Computation definition not initialized"

**Solution:**
```bash
# Initialize computation definition
yarn test  # First test will auto-init

# Or manually (see tests/k_3_hoot_program_arcium.ts)
```

---

## 📚 Related Documentation

- [Arcium Deploy Docs](https://docs.arcium.com)
- [Solana Program Deployment](https://docs.solana.com/cli/deploy-a-program)
- [Anchor Deployment](https://www.anchor-lang.com/docs/cli)

---

## 🎯 Summary

### ✅ What's Working:
- ✅ Program deployed successfully
- ✅ Program ID: `24MqGK5Ei8aKG6fCK8Ym36cHy1UvYD3zicRHWaEpekz4`
- ✅ Program executable and ready

### ⚠️ What's "Broken" (but not really):
- ⚠️ MXE init failed (expected - account already exists)
- ⚠️ This is **NOT a problem** - MXE is shared and already ready!

### 🚀 What to Do:
1. ✅ **Ignore the MXE error** - it's harmless
2. ✅ **Run tests** - everything will work
3. ✅ **Start building** - your program is ready!

---

## 💡 Pro Tips

1. **MXE account is shared**: Multiple programs can use the same MXE
2. **First deploy creates MXE**: Subsequent deploys reuse it
3. **Error is cosmetic**: Program works fine despite the error
4. **Check status**: Use `check-mxe.ts` to verify

---

**🎉 Your deployment is successful! The MXE error is just noise. Happy coding! 🚀**

