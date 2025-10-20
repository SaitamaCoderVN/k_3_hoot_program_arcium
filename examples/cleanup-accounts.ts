/**
 * Cleanup Script - Close Old Accounts and Reclaim SOL
 * 
 * This script closes answer accounts and reward pools to reclaim rent.
 * 
 * Usage:
 * ANCHOR_WALLET=~/.config/solana/id.json npx ts-node examples/cleanup-accounts.ts
 */

import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { K3HootProgramArcium } from "../target/types/k_3_hoot_program_arcium";
import { PublicKey, SystemProgram, LAMPORTS_PER_SOL, Connection } from "@solana/web3.js";

// Configuration
const DEVNET_RPC = "https://api.devnet.solana.com";

// List of accounts to close (add your account PDAs here)
const ACCOUNTS_TO_CLOSE = [
  // Example:
  // {
  //   quiz_id: 1760962013,
  //   question_id: 1,
  //   topic_id: 100,
  // },
];

async function main() {
  console.log("🧹 K3Hoot Arcium - Account Cleanup\n");
  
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
  
  // Get initial balance
  const balanceBefore = await connection.getBalance(wallet.publicKey);
  console.log("💰 Balance Before:", balanceBefore / LAMPORTS_PER_SOL, "SOL\n");

  if (ACCOUNTS_TO_CLOSE.length === 0) {
    console.log("ℹ️  No accounts configured to close.");
    console.log("   Edit ACCOUNTS_TO_CLOSE array to add accounts.\n");
    console.log("📝 Example:");
    console.log("   const ACCOUNTS_TO_CLOSE = [");
    console.log("     { quiz_id: 1760962013, question_id: 1, topic_id: 100 },");
    console.log("   ];\n");
    return;
  }

  let closedCount = 0;
  let reclaimedTotal = 0;

  // Close each account
  for (const account of ACCOUNTS_TO_CLOSE) {
    console.log(`📦 Processing Quiz ID: ${account.quiz_id}`);
    
    try {
      // Close Answer Account
      await closeAnswerAccount(
        program,
        wallet,
        account.quiz_id,
        account.question_id,
        account.topic_id
      );
      
      // Close Reward Pool
      await closeRewardPool(program, wallet, account.quiz_id);
      
      closedCount += 2; // answer account + reward pool
      
      console.log(`   ✅ Closed both accounts\n`);
    } catch (error: any) {
      console.error(`   ❌ Error:`, error.message);
      console.log("");
    }
  }

  // Get final balance
  const balanceAfter = await connection.getBalance(wallet.publicKey);
  const reclaimed = balanceAfter - balanceBefore;
  
  console.log("📊 Summary:");
  console.log(`   ✅ Accounts Closed: ${closedCount}`);
  console.log(`   💰 Balance Before: ${balanceBefore / LAMPORTS_PER_SOL} SOL`);
  console.log(`   💰 Balance After: ${balanceAfter / LAMPORTS_PER_SOL} SOL`);
  console.log(`   📈 Reclaimed: ${reclaimed / LAMPORTS_PER_SOL} SOL`);
  console.log("");
  
  console.log("✅ Cleanup completed!");
}

async function closeAnswerAccount(
  program: Program<K3HootProgramArcium>,
  wallet: anchor.Wallet,
  quizId: number,
  questionId: number,
  topicId: number
) {
  const [answerAccountPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("answer"),
      new BN(quizId).toArrayLike(Buffer, "le", 8),
      new BN(questionId).toArrayLike(Buffer, "le", 8),
      new BN(topicId).toArrayLike(Buffer, "le", 8),
    ],
    program.programId
  );

  console.log(`   🗑️  Closing Answer Account: ${answerAccountPda.toString()}`);

  // Check if account exists
  try {
    await program.account.answerAccount.fetch(answerAccountPda);
  } catch {
    console.log(`   ℹ️  Answer account doesn't exist, skipping`);
    return;
  }

  try {
    const tx = await program.methods
      .closeAnswerAccount(
        new BN(quizId),
        new BN(questionId),
        new BN(topicId)
      )
      .accountsPartial({
        answerAccount: answerAccountPda,
        authority: wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    console.log(`   ✅ Answer account closed. TX: ${tx}`);
  } catch (error: any) {
    throw new Error(`Failed to close answer account: ${error.message}`);
  }
}

async function closeRewardPool(
  program: Program<K3HootProgramArcium>,
  wallet: anchor.Wallet,
  quizId: number
) {
  const [rewardPoolPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("reward_pool"),
      new BN(quizId).toArrayLike(Buffer, "le", 8),
    ],
    program.programId
  );

  console.log(`   🗑️  Closing Reward Pool: ${rewardPoolPda.toString()}`);

  // Check if account exists
  try {
    const pool = await program.account.rewardPool.fetch(rewardPoolPda);
    
    // Check if can be closed
    if (pool.winner !== null && !pool.isClaimed) {
      throw new Error("Cannot close: winner set but reward not claimed");
    }
  } catch (error: any) {
    if (error.message.includes("Account does not exist")) {
      console.log(`   ℹ️  Reward pool doesn't exist, skipping`);
      return;
    }
    throw error;
  }

  try {
    const tx = await program.methods
      .closeRewardPool(new BN(quizId))
      .accountsPartial({
        rewardPool: rewardPoolPda,
        funder: wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    console.log(`   ✅ Reward pool closed. TX: ${tx}`);
  } catch (error: any) {
    throw new Error(`Failed to close reward pool: ${error.message}`);
  }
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

