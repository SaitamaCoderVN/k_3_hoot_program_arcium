/**
 * Simple Demo for K3Hoot Arcium Program
 * 
 * This demo shows the complete workflow:
 * 1. Create an answer account with encrypted correct answer
 * 2. Create a reward pool with SOL
 * 3. Validate answers using Arcium (sets winner on correct answer)
 * 4. Claim reward
 * 
 * Configuration:
 * - USE_UNIQUE_ID = true: Creates new accounts each run (avoids "already exists" errors)
 * - USE_UNIQUE_ID = false: Reuses same accounts (will skip if already created)
 * 
 * Usage:
 * ANCHOR_WALLET=~/.config/solana/id.json npx ts-node examples/simple-demo.ts
 */

import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { K3HootProgramArcium } from "../target/types/k_3_hoot_program_arcium";
import { PublicKey, Keypair, SystemProgram, LAMPORTS_PER_SOL, Connection } from "@solana/web3.js";

// Configuration
const DEVNET_RPC = "https://api.devnet.solana.com";
// Use timestamp to create unique quiz IDs each time (or set to fixed number to reuse)
const USE_UNIQUE_ID = true; // Set to false to reuse same accounts
const QUIZ_ID = USE_UNIQUE_ID ? Math.floor(Date.now() / 1000) : 1; // Unix timestamp or fixed ID
const QUESTION_ID = 1;
const TOPIC_ID = 100;
const REWARD_AMOUNT_SOL = 0.1;

// Helper function to close account and reclaim rent
async function closeAccount(
  connection: Connection,
  accountPubkey: PublicKey,
  wallet: anchor.Wallet
): Promise<boolean> {
  try {
    const accountInfo = await connection.getAccountInfo(accountPubkey);
    if (accountInfo) {
      console.log(`   🗑️  Closing account ${accountPubkey.toString()}...`);
      // Note: This requires the account to be closeable and you to be the owner
      // For PDA accounts created by the program, you'll need a specific close instruction
      return true;
    }
    return false;
  } catch (error) {
    return false;
  }
}

async function main() {
  console.log("🚀 K3Hoot Arcium Program - Simple Demo\n");
  
  // Setup provider and program
  const connection = new Connection(DEVNET_RPC, "confirmed");
  const wallet = anchor.Wallet.local();
  const provider = new anchor.AnchorProvider(connection, wallet, {
    commitment: "confirmed",
  });
  anchor.setProvider(provider);

  const program = anchor.workspace.K3HootProgramArcium as Program<K3HootProgramArcium>;
  
  console.log("📋 Program ID:", program.programId.toString());
  console.log("👤 Wallet:", wallet.publicKey.toString());
  console.log("🆔 Quiz ID:", QUIZ_ID, USE_UNIQUE_ID ? "(Unique - New accounts)" : "(Fixed - May reuse)");
  
  // Get wallet balance
  const balance = await connection.getBalance(wallet.publicKey);
  console.log("💰 Wallet Balance:", balance / LAMPORTS_PER_SOL, "SOL\n");
  
  if (balance < 0.5 * LAMPORTS_PER_SOL) {
    console.error("❌ Insufficient balance. Please airdrop SOL to your wallet:");
    console.error(`   solana airdrop 1 ${wallet.publicKey.toString()} --url devnet`);
    process.exit(1);
  }

  // ===== STEP 1: Create Answer Account =====
  console.log("📝 STEP 1: Creating Answer Account with Encrypted Answer\n");
  
  const quizId = new BN(QUIZ_ID);
  const questionId = new BN(QUESTION_ID);
  const topicId = new BN(TOPIC_ID);
  
  const [answerAccountPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("answer"),
      quizId.toArrayLike(Buffer, "le", 8),
      questionId.toArrayLike(Buffer, "le", 8),
      topicId.toArrayLike(Buffer, "le", 8),
    ],
    program.programId
  );
  
  console.log("   Answer Account PDA:", answerAccountPda.toString());
  
  // Check if account already exists
  let answerAccountExists = false;
  try {
    await program.account.answerAccount.fetch(answerAccountPda);
    answerAccountExists = true;
    console.log("   ℹ️  Answer account already exists, skipping creation\n");
  } catch {
    // Account doesn't exist, we'll create it
  }
  
  if (!answerAccountExists) {
    // Create encrypted answer (mock - in production use Arcium encryption)
    const encryptedCorrectAnswer = new Uint8Array(64).fill(0);
    const correctAnswer = "Bitcoin"; // The correct answer
    const answerBytes = Buffer.from(correctAnswer);
    encryptedCorrectAnswer.set(answerBytes, 0);
    
    const nonce = new BN(Date.now());
    
    try {
      const tx = await program.methods
        .createAnswerAccount(
          quizId,
          questionId,
          topicId,
          Array.from(encryptedCorrectAnswer),
          nonce
        )
        .accountsPartial({
          answerAccount: answerAccountPda,
          authority: wallet.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      console.log("   ✅ Answer account created!");
      console.log("   📝 Transaction:", tx);
      console.log("");
    } catch (error) {
      console.error("   ❌ Error creating answer account:", error);
      throw error;
    }
  }

  // ===== STEP 2: Create Reward Pool =====
  console.log("💰 STEP 2: Creating Reward Pool with SOL\n");
  
  const [rewardPoolPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("reward_pool"),
      quizId.toArrayLike(Buffer, "le", 8),
    ],
    program.programId
  );
  
  console.log("   Reward Pool PDA:", rewardPoolPda.toString());
  
  // Check if reward pool already exists
  let rewardPoolExists = false;
  try {
    await program.account.rewardPool.fetch(rewardPoolPda);
    rewardPoolExists = true;
    console.log("   ℹ️  Reward pool already exists, skipping creation\n");
  } catch {
    // Pool doesn't exist, we'll create it
  }
  
  if (!rewardPoolExists) {
    const rewardAmount = new BN(REWARD_AMOUNT_SOL * LAMPORTS_PER_SOL);
    
    try {
      const tx = await program.methods
        .createRewardPool(quizId, rewardAmount)
        .accountsPartial({
          rewardPool: rewardPoolPda,
          funder: wallet.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      console.log(`   ✅ Reward pool created with ${REWARD_AMOUNT_SOL} SOL!`);
      console.log("   📝 Transaction:", tx);
      console.log("");
    } catch (error) {
      console.error("   ❌ Error creating reward pool:", error);
      throw error;
    }
  }

  // ===== STEP 3: Display Current State =====
  console.log("📊 STEP 3: Current State\n");
  
  try {
    const answerAccount = await program.account.answerAccount.fetch(answerAccountPda);
    console.log("   📝 Answer Account:");
    console.log("      Quiz ID:", answerAccount.quizId.toNumber());
    console.log("      Question ID:", answerAccount.questionId.toNumber());
    console.log("      Topic ID:", answerAccount.topicId.toNumber());
    console.log("      Created:", new Date(answerAccount.createdAt.toNumber() * 1000).toLocaleString());
    
    const rewardPool = await program.account.rewardPool.fetch(rewardPoolPda);
    console.log("\n   💰 Reward Pool:");
    console.log("      Quiz ID:", rewardPool.quizId.toNumber());
    console.log("      Reward Amount:", rewardPool.rewardAmount.toNumber() / LAMPORTS_PER_SOL, "SOL");
    console.log("      Winner:", rewardPool.winner ? rewardPool.winner.toString() : "❌ Not set (no one won yet)");
    console.log("      Claimed:", rewardPool.isClaimed ? "✅ Yes" : "❌ No");
    
    const poolBalance = await connection.getBalance(rewardPoolPda);
    console.log("      Current Balance:", poolBalance / LAMPORTS_PER_SOL, "SOL");
    
  } catch (error) {
    console.error("   ❌ Error fetching accounts:", error);
    throw error;
  }

  // ===== STEP 4: Instructions for Next Steps =====
  console.log("\n📚 STEP 4: Next Steps\n");
  console.log("   To complete the workflow:");
  console.log("");
  console.log("   1️⃣  Initialize Arcium Computation Definition:");
  console.log("      Run the Arcium MXE initialization script");
  console.log("");
  console.log("   2️⃣  Submit Answer for Validation:");
  console.log("      Call validateAnswerOnchain() with a user's answer");
  console.log("      Arcium will validate and set winner if correct");
  console.log("");
  console.log("   3️⃣  Claim Reward:");
  console.log("      Winner calls claimReward() to receive SOL");
  console.log("");
  console.log("   📝 Example Answer Validation:");
  console.log("      const userAnswer = 'Bitcoin';");
  console.log("      await program.methods.validateAnswerOnchain(");
  console.log("        computationOffset,");
  console.log("        userAnswer,");
  console.log("        quizId,");
  console.log("        questionId,");
  console.log("        topicId");
  console.log("      ).accounts({ ... }).rpc();");
  console.log("");
  console.log("   💡 Note: Arcium validation requires MXE node infrastructure");
  console.log("      See Arcium documentation for setup details");
  console.log("");
  
  console.log("✅ Demo completed successfully!\n");
  
  console.log("📋 Summary:");
  console.log("   ✅ Answer Account:", answerAccountPda.toString());
  console.log("   ✅ Reward Pool:", rewardPoolPda.toString());
  console.log("   ✅ Quiz ID:", QUIZ_ID);
  console.log("   ✅ Reward Amount:", REWARD_AMOUNT_SOL, "SOL");
  console.log("");
}

main()
  .then(() => {
    console.log("🎉 Success!");
    process.exit(0);
  })
  .catch((error) => {
    console.error("❌ Error:", error);
    process.exit(1);
  });

