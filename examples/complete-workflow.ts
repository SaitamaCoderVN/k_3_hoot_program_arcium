/**
 * Complete Workflow Demo - K3Hoot with Simple Answers
 * 
 * This demo shows the COMPLETE workflow:
 * 1. Create answer account (correct answer: A, B, C, or D)
 * 2. Create reward pool (0.1 SOL)
 * 3. User submits answer
 * 4. Winner claims reward
 * 
 * Usage:
 * ANCHOR_WALLET=~/.config/solana/id.json npx ts-node examples/complete-workflow.ts
 */

import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { K3HootProgramArcium } from "../target/types/k_3_hoot_program_arcium";
import { PublicKey, Keypair, SystemProgram, LAMPORTS_PER_SOL, Connection } from "@solana/web3.js";

// Configuration
const DEVNET_RPC = "https://api.devnet.solana.com";
const USE_UNIQUE_ID = true;
const QUIZ_ID = USE_UNIQUE_ID ? Math.floor(Date.now() / 1000) : 1;
const QUESTION_ID = 1;
const TOPIC_ID = 100;
const REWARD_AMOUNT_SOL = 0.1;

// Quiz Configuration
const CORRECT_ANSWER = "B"; // Đáp án đúng (A, B, C, hoặc D)
const QUIZ_QUESTION = "What is Solana's consensus mechanism?";
const OPTIONS = [
  "A. Proof of Work",
  "B. Proof of History + Proof of Stake",
  "C. Delegated Proof of Stake",
  "D. Proof of Authority"
];

async function main() {
  console.log("🎮 K3Hoot Complete Workflow Demo\n");
  
  // Setup
  const connection = new Connection(DEVNET_RPC, "confirmed");
  const wallet = anchor.Wallet.local();
  const provider = new anchor.AnchorProvider(connection, wallet, {
    commitment: "confirmed",
  });
  anchor.setProvider(provider);

  const program = anchor.workspace.K3HootProgramArcium as Program<K3HootProgramArcium>;
  
  console.log("📋 Program ID:", program.programId.toString());
  console.log("👤 Wallet:", wallet.publicKey.toString());
  console.log("🆔 Quiz ID:", QUIZ_ID);
  console.log("💰 Wallet Balance:", (await connection.getBalance(wallet.publicKey)) / LAMPORTS_PER_SOL, "SOL\n");

  const quizId = new BN(QUIZ_ID);
  const questionId = new BN(QUESTION_ID);
  const topicId = new BN(TOPIC_ID);

  // ===== STEP 1: Setup Quiz =====
  console.log("=" .repeat(60));
  console.log("STEP 1: Setup Quiz with Answer and Reward Pool");
  console.log("=".repeat(60) + "\n");

  console.log("📝 Question:", QUIZ_QUESTION);
  console.log("\nOptions:");
  OPTIONS.forEach(opt => console.log("  ", opt));
  console.log("\n✅ Correct Answer:", CORRECT_ANSWER);
  console.log("💰 Reward:", REWARD_AMOUNT_SOL, "SOL\n");

  const [answerAccountPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("answer"),
      quizId.toArrayLike(Buffer, "le", 8),
      questionId.toArrayLike(Buffer, "le", 8),
      topicId.toArrayLike(Buffer, "le", 8),
    ],
    program.programId
  );

  const [rewardPoolPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("reward_pool"),
      quizId.toArrayLike(Buffer, "le", 8),
    ],
    program.programId
  );

  // Create answer account
  console.log("⏳ Creating answer account...");
  const encryptedAnswer = new Uint8Array(64).fill(0);
  encryptedAnswer[0] = CORRECT_ANSWER.charCodeAt(0); // Store 'A'=65, 'B'=66, etc.
  const nonce = new BN(Date.now());

  try {
    const tx1 = await program.methods
      .createAnswerAccount(
        quizId,
        questionId,
        topicId,
        Array.from(encryptedAnswer),
        nonce
      )
      .accountsPartial({
        answerAccount: answerAccountPda,
        authority: wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    console.log("✅ Answer account created!");
    console.log("   PDA:", answerAccountPda.toString());
    console.log("   TX:", tx1.slice(0, 20) + "...\n");
  } catch (error: any) {
    console.log("ℹ️  Answer account already exists\n");
  }

  // Create reward pool
  console.log("⏳ Creating reward pool...");
  const rewardAmount = new BN(REWARD_AMOUNT_SOL * LAMPORTS_PER_SOL);

  try {
    const tx2 = await program.methods
      .createRewardPool(quizId, rewardAmount)
      .accountsPartial({
        rewardPool: rewardPoolPda,
        funder: wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    console.log("✅ Reward pool created!");
    console.log("   PDA:", rewardPoolPda.toString());
    console.log("   Amount:", REWARD_AMOUNT_SOL, "SOL");
    console.log("   TX:", tx2.slice(0, 20) + "...\n");
  } catch (error: any) {
    console.log("ℹ️  Reward pool already exists\n");
  }

  // ===== STEP 2: User Tries Wrong Answer =====
  console.log("=" .repeat(60));
  console.log("STEP 2: User Submits Wrong Answer");
  console.log("=".repeat(60) + "\n");

  const wrongAnswer = "A"; // Wrong answer
  console.log("🙋 User tries:", wrongAnswer);
  console.log("⏳ Submitting answer...\n");

  try {
    const tx3 = await program.methods
      .submitAnswerMock(wrongAnswer)
      .accountsPartial({
        answerAccount: answerAccountPda,
        rewardPool: rewardPoolPda,
        user: wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    await connection.confirmTransaction(tx3);
    console.log("❌ Wrong answer! No winner set");
    console.log("   TX:", tx3.slice(0, 20) + "...\n");
  } catch (error: any) {
    console.log("   Error:", error.message, "\n");
  }

  // Check pool status
  let pool = await program.account.rewardPool.fetch(rewardPoolPda);
  console.log("📊 Pool Status:");
  console.log("   Winner:", pool.winner ? pool.winner.toString() : "❌ None");
  console.log("   Claimed:", pool.isClaimed ? "✅ Yes" : "❌ No\n");

  // ===== STEP 3: User Submits Correct Answer =====
  console.log("=" .repeat(60));
  console.log("STEP 3: User Submits Correct Answer");
  console.log("=".repeat(60) + "\n");

  console.log("🙋 User tries:", CORRECT_ANSWER);
  console.log("⏳ Submitting answer...\n");

  try {
    const tx4 = await program.methods
      .submitAnswerMock(CORRECT_ANSWER)
      .accountsPartial({
        answerAccount: answerAccountPda,
        rewardPool: rewardPoolPda,
        user: wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    await connection.confirmTransaction(tx4);
    console.log("✅ Correct answer!");
    console.log("   TX:", tx4.slice(0, 20) + "...\n");
  } catch (error: any) {
    console.log("   Error:", error.message, "\n");
  }

  // Check pool status again
  pool = await program.account.rewardPool.fetch(rewardPoolPda);
  console.log("📊 Pool Status:");
  console.log("   Winner:", pool.winner ? "✅ " + pool.winner.toString() : "❌ None");
  console.log("   Claimed:", pool.isClaimed ? "✅ Yes" : "❌ No\n");

  if (!pool.winner) {
    console.log("❌ No winner set. Cannot claim reward.\n");
    return;
  }

  // ===== STEP 4: Winner Claims Reward =====
  console.log("=" .repeat(60));
  console.log("STEP 4: Winner Claims Reward");
  console.log("=".repeat(60) + "\n");

  const balanceBefore = await connection.getBalance(wallet.publicKey);
  console.log("💰 Balance Before:", balanceBefore / LAMPORTS_PER_SOL, "SOL");

  console.log("⏳ Claiming reward...\n");

  try {
    const tx5 = await program.methods
      .claimReward()
      .accountsPartial({
        rewardPool: rewardPoolPda,
        claimer: wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    await connection.confirmTransaction(tx5);
    console.log("✅ Reward claimed successfully!");
    console.log("   TX:", tx5.slice(0, 20) + "...\n");
  } catch (error: any) {
    console.log("❌ Error claiming:", error.message, "\n");
  }

  const balanceAfter = await connection.getBalance(wallet.publicKey);
  const gained = (balanceAfter - balanceBefore) / LAMPORTS_PER_SOL;

  console.log("💰 Balance After:", balanceAfter / LAMPORTS_PER_SOL, "SOL");
  console.log("📈 Gained:", gained.toFixed(4), "SOL\n");

  // ===== FINAL STATUS =====
  console.log("=" .repeat(60));
  console.log("FINAL STATUS");
  console.log("=".repeat(60) + "\n");

  pool = await program.account.rewardPool.fetch(rewardPoolPda);
  const answerAcc = await program.account.answerAccount.fetch(answerAccountPda);

  console.log("📝 Quiz Info:");
  console.log("   Question:", QUIZ_QUESTION);
  console.log("   Correct Answer:", CORRECT_ANSWER);
  console.log("   Reward:", REWARD_AMOUNT_SOL, "SOL\n");

  console.log("👤 Winner:", pool.winner?.toString());
  console.log("✅ Claimed:", pool.isClaimed ? "Yes" : "No");
  console.log("💵 Claimed Amount:", gained.toFixed(4), "SOL\n");

  console.log("📋 Account PDAs:");
  console.log("   Answer Account:", answerAccountPda.toString());
  console.log("   Reward Pool:", rewardPoolPda.toString());
  console.log("   Quiz ID:", QUIZ_ID, "\n");

  console.log("🎉 Complete workflow finished successfully!");
}

main()
  .then(() => {
    console.log("\n✅ Demo completed!");
    process.exit(0);
  })
  .catch((error) => {
    console.error("\n❌ Error:", error);
    process.exit(1);
  });

