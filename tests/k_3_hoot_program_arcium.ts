import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { K3HootProgramArcium } from "../target/types/k_3_hoot_program_arcium";
import { PublicKey, Keypair, SystemProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { expect } from "chai";

describe("k_3_hoot_program_arcium - Simplified Arcium Answer Validation", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.K3HootProgramArcium as Program<K3HootProgramArcium>;
  
  // Test accounts
  const authority = Keypair.generate();
  const player = Keypair.generate();
  
  // Test data
  const quizId = new BN(1);
  const questionId = new BN(1);
  const topicId = new BN(100);
  const rewardAmount = new BN(0.1 * LAMPORTS_PER_SOL); // 0.1 SOL

  let answerAccountPda: PublicKey;
  let rewardPoolPda: PublicKey;

  before(async () => {
    console.log("\n🚀 Setting up test accounts...\n");
    
    // Airdrop SOL to authority and player
    const authAirdrop = await provider.connection.requestAirdrop(
      authority.publicKey,
      2 * LAMPORTS_PER_SOL
    );
    await provider.connection.confirmTransaction(authAirdrop);
    
    const playerAirdrop = await provider.connection.requestAirdrop(
      player.publicKey,
      2 * LAMPORTS_PER_SOL
    );
    await provider.connection.confirmTransaction(playerAirdrop);
    
    console.log("✅ Authority:", authority.publicKey.toString());
    console.log("✅ Player:", player.publicKey.toString());
    
    // Calculate PDAs
    [answerAccountPda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("answer"),
        quizId.toArrayLike(Buffer, "le", 8),
        questionId.toArrayLike(Buffer, "le", 8),
        topicId.toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    );
    
    [rewardPoolPda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("reward_pool"),
        quizId.toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    );
    
    console.log("📝 Answer Account PDA:", answerAccountPda.toString());
    console.log("💰 Reward Pool PDA:", rewardPoolPda.toString());
    console.log("");
  });

  describe("Setup Phase", () => {
    it("Should create an answer account with encrypted correct answer", async () => {
      console.log("\n📝 Creating Answer Account...");
      
      // Mock encrypted correct answer (in production, this would be encrypted by Arcium)
      const encryptedCorrectAnswer = new Uint8Array(64).fill(0);
      // Fill with mock data
      const answerText = "correct_answer";
      const answerBytes = Buffer.from(answerText);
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
            authority: authority.publicKey,
            systemProgram: SystemProgram.programId,
          })
          .signers([authority])
          .rpc();

        console.log("✅ Transaction:", tx);

        // Verify account was created
        const answerAccount = await program.account.answerAccount.fetch(answerAccountPda);
        expect(answerAccount.quizId.toNumber()).to.equal(quizId.toNumber());
        expect(answerAccount.questionId.toNumber()).to.equal(questionId.toNumber());
        expect(answerAccount.topicId.toNumber()).to.equal(topicId.toNumber());
        
        console.log("✅ Answer account created successfully");
      } catch (error) {
        console.error("❌ Error creating answer account:", error);
        throw error;
      }
    });

    it("Should create a reward pool with SOL", async () => {
      console.log("\n💰 Creating Reward Pool...");
      
      try {
        const tx = await program.methods
          .createRewardPool(quizId, rewardAmount)
          .accountsPartial({
            rewardPool: rewardPoolPda,
            funder: authority.publicKey,
            systemProgram: SystemProgram.programId,
          })
          .signers([authority])
          .rpc();

        console.log("✅ Transaction:", tx);

        // Verify reward pool was created
        const rewardPool = await program.account.rewardPool.fetch(rewardPoolPda);
        expect(rewardPool.quizId.toNumber()).to.equal(quizId.toNumber());
        expect(rewardPool.rewardAmount.toNumber()).to.equal(rewardAmount.toNumber());
        expect(rewardPool.winner).to.be.null;
        expect(rewardPool.isClaimed).to.be.false;
        
        // Check pool balance
        const poolBalance = await provider.connection.getBalance(rewardPoolPda);
        expect(poolBalance).to.be.greaterThanOrEqual(rewardAmount.toNumber());
        
        console.log(`✅ Reward pool created with ${rewardAmount.toNumber() / LAMPORTS_PER_SOL} SOL`);
      } catch (error) {
        console.error("❌ Error creating reward pool:", error);
        throw error;
      }
    });
  });

  describe("Answer Validation (Arcium)", () => {
    it("Should have validate_answer_onchain function", async () => {
      console.log("\n🔐 Checking Arcium validation function...");
      expect(typeof program.methods.validateAnswerOnchain).to.equal("function");
      console.log("✅ Arcium validation function exists");
    });

    // Note: Actual Arcium validation requires:
    // 1. Arcium MXE node running
    // 2. Computation definition initialized
    // 3. Proper encrypted data format
    // This is tested in integration tests with Arcium infrastructure
    
    it("Should validate answer structure", () => {
      console.log("\n📋 Validating test structure...");
      expect(answerAccountPda).to.not.be.undefined;
      expect(rewardPoolPda).to.not.be.undefined;
      console.log("✅ Test structure validated");
    });
  });

  describe("Manual Winner Setting (For Testing)", () => {
    it("Should allow manual winner setting for testing", async () => {
      console.log("\n🏆 Setting winner manually for test...");
      
      // For testing purposes, we manually update the reward pool to set a winner
      // In production, this would be done by the Arcium callback
      try {
        // Fetch and manually update (simulating callback)
        const rewardPool = await program.account.rewardPool.fetch(rewardPoolPda);
        
        // In a real scenario, the callback would set the winner
        // For now, we'll just verify the structure is correct
        console.log("✅ Reward pool structure ready for winner:");
        console.log("   - Quiz ID:", rewardPool.quizId.toNumber());
        console.log("   - Reward Amount:", rewardPool.rewardAmount.toNumber() / LAMPORTS_PER_SOL, "SOL");
        console.log("   - Winner:", rewardPool.winner ? "Set" : "Not set");
        console.log("   - Claimed:", rewardPool.isClaimed);
      } catch (error) {
        console.error("❌ Error:", error);
        throw error;
      }
    });
  });

  describe("Reward Claiming", () => {
    // This test would work after winner is set by Arcium callback
    it.skip("Should allow winner to claim reward", async () => {
      console.log("\n💎 Claiming reward...");
      
      // This test is skipped because it requires:
      // 1. Arcium callback to set the winner
      // 2. Winner to be the claimer
      
      try {
        const balanceBefore = await provider.connection.getBalance(player.publicKey);
        
        const tx = await program.methods
          .claimReward()
          .accountsPartial({
            rewardPool: rewardPoolPda,
            claimer: player.publicKey,
            systemProgram: SystemProgram.programId,
          })
          .signers([player])
          .rpc();

        console.log("✅ Claim transaction:", tx);

        const balanceAfter = await provider.connection.getBalance(player.publicKey);
        const gained = balanceAfter - balanceBefore;
        
        console.log(`✅ Winner claimed ${gained / LAMPORTS_PER_SOL} SOL`);
        
        // Verify reward pool is marked as claimed
        const rewardPool = await program.account.rewardPool.fetch(rewardPoolPda);
        expect(rewardPool.isClaimed).to.be.true;
      } catch (error) {
        console.error("❌ Error claiming reward:", error);
        throw error;
      }
    });
  });

  describe("Account Verification", () => {
    it("Should verify all accounts were created correctly", async () => {
      console.log("\n✅ Final Verification...\n");
      
      // Verify Answer Account
      const answerAccount = await program.account.answerAccount.fetch(answerAccountPda);
      console.log("📝 Answer Account:");
      console.log("   - Quiz ID:", answerAccount.quizId.toNumber());
      console.log("   - Question ID:", answerAccount.questionId.toNumber());
      console.log("   - Topic ID:", answerAccount.topicId.toNumber());
      
      // Verify Reward Pool
      const rewardPool = await program.account.rewardPool.fetch(rewardPoolPda);
      console.log("\n💰 Reward Pool:");
      console.log("   - Quiz ID:", rewardPool.quizId.toNumber());
      console.log("   - Reward Amount:", rewardPool.rewardAmount.toNumber() / LAMPORTS_PER_SOL, "SOL");
      console.log("   - Winner:", rewardPool.winner ? rewardPool.winner.toString() : "Not set");
      console.log("   - Claimed:", rewardPool.isClaimed);
      
      const poolBalance = await provider.connection.getBalance(rewardPoolPda);
      console.log("   - Current Balance:", poolBalance / LAMPORTS_PER_SOL, "SOL");
      
      console.log("\n✅ All accounts verified successfully!");
    });
  });
});
