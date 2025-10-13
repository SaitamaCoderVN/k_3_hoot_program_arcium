import { RescueCipher, x25519 } from "@arcium-hq/client";
import { randomBytes } from "crypto";
import * as anchor from "@coral-xyz/anchor";
import { Program, AnchorProvider, Wallet } from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey, SystemProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import fs from "fs";
import path from "path";

/**
 * 🎮 K-3-HOOT QUIZ GAME WITH ARCIUM ENCRYPTION
 * 
 * Flow:
 * 1. Creator: Create quiz set with reward pool
 * 2. Creator: Encrypt correct answers & store onchain
 * 3. Player: Encrypt their answers & submit for validation
 * 4. Arcium MPC: Compare encrypted answers securely
 * 5. Winner: Claim reward if all answers correct
 */

// Helper function to get MXE public key
async function getMXEPublicKeyWithRetry(
  provider: AnchorProvider,
  maxRetries: number = 3
): Promise<Uint8Array> {
  // MXE account address from deployment (fixed for your cluster)
  const mxeAddress = new PublicKey("ArzMiwPGBNx4DHWVKRbonUsEhjQY194eKHts873GKkog");
  
  console.log(`🔍 Using MXE at: ${mxeAddress.toString()}`);
  
  try {
    const mxeAccount = await provider.connection.getAccountInfo(mxeAddress);
    
    if (!mxeAccount) {
      throw new Error(`MXE account not found at ${mxeAddress.toString()}`);
    }
    
    console.log(`✅ MXE account found! Size: ${mxeAccount.data.length} bytes`);
    
    // Parse MXE account to get x25519 public key
    // Standard: 8 bytes discriminator + 32 bytes public key
    const mxePublicKey = new Uint8Array(mxeAccount.data.slice(8, 40));
    
    console.log(`✅ MXE public key: ${Buffer.from(mxePublicKey).toString('hex')}`);
    return mxePublicKey;
    
  } catch (error: any) {
    console.error(`❌ Failed to fetch MXE:`, error.message);
    throw error;
  }
}

/**
 * Encrypt answer using RescueCipher (following Arcium docs pattern)
 */
async function encryptAnswer(
  answerValue: number,  // 0=A, 1=B, 2=C, 3=D
  provider: AnchorProvider
): Promise<{
  encryptedAnswer: number[],
  arciumPubkey: number[],
  nonce: Buffer
}> {
  // Step 1: Prepare plaintext
  const plaintext = [BigInt(answerValue)];
  
  // Step 2: Fetch MXE public key
  const mxePublicKey = await getMXEPublicKeyWithRetry(provider);
  
  // Step 3: Generate client keys
  const privateKey = x25519.utils.randomSecretKey();
  const publicKey = x25519.getPublicKey(privateKey);
  const nonce = randomBytes(16);
  
  // Step 4: Create shared secret and encrypt
  const sharedSecret = x25519.getSharedSecret(privateKey, mxePublicKey);
  const cipher = new RescueCipher(sharedSecret);
  const ciphertext = cipher.encrypt(plaintext, nonce);
  
  // Convert to array format
  const ciphertextArray = ciphertext instanceof Uint8Array 
    ? Array.from(ciphertext)
    : Array.from(Buffer.concat((ciphertext as any).map((arr: any) => Buffer.from(arr))));
  
  return {
    encryptedAnswer: ciphertextArray,
    arciumPubkey: Array.from(publicKey),
    nonce
  };
}

/**
 * Create a new quiz set
 */
async function createQuizSet(
  program: Program,
  provider: AnchorProvider,
  quizName: string,
  questionCount: number,
  rewardAmount: number,
  uniqueId: number
): Promise<PublicKey> {
  
  console.log(`\n📝 Creating quiz: "${quizName}"`);
  console.log(`   Questions: ${questionCount}`);
  console.log(`   Reward: ${rewardAmount / LAMPORTS_PER_SOL} SOL`);
  
  const [quizSetPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("quiz_set"),
      provider.wallet.publicKey.toBuffer(),
      Buffer.from([uniqueId])
    ],
    program.programId
  );
  
  const [vaultPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), quizSetPda.toBuffer()],
    program.programId
  );
  
  try {
    const tx = await program.methods
      .createQuizSet(
        quizName,
        questionCount,
        uniqueId,
        new anchor.BN(rewardAmount)
      )
      .accounts({
        quizSet: quizSetPda,
        vault: vaultPda,
        authority: provider.wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    
    console.log(`✅ Quiz created: ${quizSetPda.toString()}`);
    console.log(`   TX: ${tx.substring(0, 16)}...`);
    
    return quizSetPda;
    
  } catch (error: any) {
    console.error(`❌ Failed to create quiz:`, error.message);
    throw error;
  }
}

/**
 * Initialize computation definition for validate_answer
 * This must be called once before validating any answers
 */
async function initValidateAnswerCompDef(
  program: Program,
  provider: AnchorProvider
): Promise<void> {
  
  console.log(`\n🔧 Initializing Arcium computation definition...`);
  
  const arciumProgramId = new PublicKey("BKck65TgoKRokMjQM3datB9oRwJ8rAj2jxPXvHXUvcL6");
  const mxePda = new PublicKey("ArzMiwPGBNx4DHWVKRbonUsEhjQY194eKHts873GKkog");
  
  // ✅ FIX: Use the expected comp_def address from Arcium logs
  const compDefPda = new PublicKey("DmQjd2pD4LnuMM5KuQxLw8fmwpoFiQNxj4YSARX1hutd");
  
  console.log(`📍 Comp Def PDA: ${compDefPda.toString()}`);
  
  try {
    // Check if already initialized
    const compDefAccount = await provider.connection.getAccountInfo(compDefPda);
    if (compDefAccount) {
      console.log(`✅ Computation definition already initialized`);
      return;
    }
    
    const tx = await program.methods
      .initValidateAnswerCompDef()
      .accounts({
        payer: provider.wallet.publicKey,
        mxeAccount: mxePda,
        compDefAccount: compDefPda,
        arciumProgram: arciumProgramId,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    
    console.log(`✅ Computation definition initialized`);
    console.log(`   TX: ${tx.substring(0, 16)}...`);
    
  } catch (error: any) {
    console.error(`❌ Failed to init comp def:`, error.message);
    throw error;
  }
}

/**
 * Add encrypted question to quiz
 */
async function addEncryptedQuestion(
  program: Program,
  provider: AnchorProvider,
  quizSetPda: PublicKey,
  questionIndex: number,
  correctAnswer: number  // 0=A, 1=B, 2=C, 3=D
): Promise<void> {
  
  console.log(`\n🔐 Adding question ${questionIndex}...`);
  console.log(`   Correct answer: ${String.fromCharCode(65 + correctAnswer)}`);
  
  // Encrypt the correct answer
  const { encryptedAnswer, arciumPubkey, nonce } = await encryptAnswer(correctAnswer, provider);
  
  const [questionBlockPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("question_block"),
      quizSetPda.toBuffer(),
      Buffer.from([questionIndex])
    ],
    program.programId
  );
  
  // Convert nonce to u128 (16 bytes)
  const nonceU128 = new anchor.BN(nonce);
  
  try {
    const tx = await program.methods
      .addEncryptedQuestionBlock(
        questionIndex,
        encryptedAnswer,
        arciumPubkey,
        nonceU128
      )
      .accounts({
        questionBlock: questionBlockPda,
        quizSet: quizSetPda,
        authority: provider.wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    
    console.log(`✅ Question ${questionIndex} added`);
    console.log(`   Encrypted: ${Buffer.from(encryptedAnswer).toString('hex').substring(0, 16)}...`);
    
  } catch (error: any) {
    console.error(`❌ Failed to add question:`, error.message);
    throw error;
  }
}

/**
 * Validate user's answer
 */
async function validateAnswer(
  program: Program,
  provider: AnchorProvider,
  quizSetPda: PublicKey,
  questionIndex: number,
  userAnswer: number
): Promise<void> {
  
  console.log(`\n🎯 Validating answer for question ${questionIndex}...`);
  console.log(`   User selected: ${String.fromCharCode(65 + userAnswer)}`);
  
  // Encrypt user's answer
  const { encryptedAnswer } = await encryptAnswer(userAnswer, provider);
  
  const [questionBlockPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("question_block"),
      quizSetPda.toBuffer(),
      Buffer.from([questionIndex])
    ],
    program.programId
  );
  
  const computationOffset = new anchor.BN(Date.now());
  
  // Derive all Arcium accounts
  const arciumProgramId = new PublicKey("BKck65TgoKRokMjQM3datB9oRwJ8rAj2jxPXvHXUvcL6");
  
  // Use the actual MXE address from deployment
  const mxePda = new PublicKey("ArzMiwPGBNx4DHWVKRbonUsEhjQY194eKHts873GKkog");
  
  // ✅ FIX: Derive cluster PDA from MXE account key, not cluster ID
  const [clusterPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("cluster"),
      mxePda.toBuffer()  // Use MXE account key directly
    ],
    arciumProgramId
  );
  console.log(`📍 Cluster PDA: ${clusterPda.toString()}`);
  
  const [signPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("sign")],
    program.programId
  );
  
  const [mempoolPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("mempool")],
    arciumProgramId
  );
  
  const [execpoolPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("execpool")],
    arciumProgramId
  );
  
  const [computationPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("computation"), computationOffset.toArrayLike(Buffer, 'le', 8)],
    arciumProgramId
  );
  
  const compDefPda = new PublicKey("DmQjd2pD4LnuMM5KuQxLw8fmwpoFiQNxj4YSARX1hutd");
  
  const feePoolPda = new PublicKey("6xNY4qzNu7W4k2qY6pJLV3okeQVx3MxJVjhKhR7UMFX8");
  const clockPda = new PublicKey("SysvarC1ock11111111111111111111111111111111");
  
  try {
    const tx = await program.methods
      .validateAnswerOnchain(
        computationOffset,
        encryptedAnswer,
        questionIndex
      )
      .accounts({
        payer: provider.wallet.publicKey,
        signPdaAccount: signPda,
        questionBlock: questionBlockPda,
        quizSet: quizSetPda,
        mxeAccount: mxePda,
        mempoolAccount: mempoolPda,
        executingPool: execpoolPda,
        computationAccount: computationPda,
        compDefAccount: compDefPda,
        clusterAccount: clusterPda,
        poolAccount: feePoolPda,
        clockAccount: clockPda,
        systemProgram: SystemProgram.programId,
        arciumProgram: arciumProgramId,
      })
      .rpc();
    
    console.log(`✅ Validation queued`);
    console.log(`   TX: ${tx.substring(0, 16)}...`);
    console.log(`⏳ Waiting for Arcium MPC...`);
    
    await new Promise(resolve => setTimeout(resolve, 5000));
    
  } catch (error: any) {
    console.error(`❌ Validation failed:`, error.message);
    if (error.logs) {
      console.error("Logs:", error.logs);
    }
    throw error;
  }
}

/**
 * Claim reward
 */
async function claimReward(
  program: Program,
  provider: AnchorProvider,
  quizSetPda: PublicKey
): Promise<void> {
  
  console.log(`\n💰 Claiming reward...`);
  
  const [vaultPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), quizSetPda.toBuffer()],
    program.programId
  );
  
  try {
    const tx = await program.methods
      .claimReward()
      .accounts({
        quizSet: quizSetPda,
        vault: vaultPda,
        claimer: provider.wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    
    console.log(`✅ Reward claimed!`);
    console.log(`   TX: ${tx.substring(0, 16)}...`);
    
  } catch (error: any) {
    console.error(`❌ Claim failed:`, error.message);
    throw error;
  }
}

/**
 * Check quiz status
 */
async function checkQuizStatus(
  program: Program,
  quizSetPda: PublicKey
): Promise<any> {
  try {
    const accountInfo = await program.provider.connection.getAccountInfo(quizSetPda);
    if (!accountInfo) {
      throw new Error("Quiz set not found");
    }
    
    // Parse manually: 8 bytes discriminator + data
    const data = accountInfo.data;
    const questionCount = data[8 + 32 + 32 + 4 + 100]; // Skip authority, name
    const isInitialized = data[8 + 32 + 32 + 4 + 100 + 1] === 1;
    const correctAnswersCount = data[8 + 32 + 32 + 4 + 100 + 1 + 8 + 1 + 8 + 1 + 33];
    
    console.log(`\n📊 Quiz Status:`);
    console.log(`   Address: ${quizSetPda.toString()}`);
    console.log(`   Questions: ${questionCount}`);
    console.log(`   Initialized: ${isInitialized}`);
    console.log(`   Correct answers: ${correctAnswersCount}`);
    
    return { questionCount, isInitialized, correctAnswersCount };
  } catch (error: any) {
    console.error(`❌ Failed to fetch quiz:`, error.message);
    throw error;
  }
}

// ===== MAIN DEMO =====
async function main() {
  console.log("\n" + "=".repeat(70));
  console.log("🎮 K-3-HOOT QUIZ GAME - ARCIUM ENCRYPTED ANSWERS");
  console.log("=".repeat(70));
  
  // Setup connection
  const connection = new Connection("https://devnet.helius-rpc.com/?api-key=fd203766-a6ec-407b-824d-40e6b7bc44e5", "confirmed");
  
  // Load wallet
  let walletKeypair: Keypair;
  try {
    const homeDir = process.env.HOME || process.env.USERPROFILE;
    const walletPath = path.join(homeDir!, ".config", "solana", "id.json");
    walletKeypair = Keypair.fromSecretKey(
      Uint8Array.from(JSON.parse(fs.readFileSync(walletPath, "utf-8")))
    );
    console.log(`\n✅ Wallet loaded: ${walletPath}`);
  } catch {
    console.log("\n⚠️  Generating new wallet...");
    walletKeypair = Keypair.generate();
  }
  
  const wallet = new Wallet(walletKeypair);
  const provider = new AnchorProvider(connection, wallet, {
    commitment: "confirmed",
  });
  
  anchor.setProvider(provider);
  
  // Load program
  const programId = new PublicKey("3RketENsQDUBBGWEXUySxeDRRinbUcxpujnS2VTvNKCZ");
  const idl = JSON.parse(
    fs.readFileSync("./target/idl/k_3_hoot_program_arcium.json", "utf-8")
  );
  const program = new Program(idl as anchor.Idl, provider);
  
  console.log(`\n📍 Program ID: ${programId.toString()}`);
  console.log(`👤 Wallet: ${provider.wallet.publicKey.toString()}`);
  
  const balance = await connection.getBalance(provider.wallet.publicKey);
  console.log(`💰 Balance: ${balance / LAMPORTS_PER_SOL} SOL`);
  
  console.log("\n" + "=".repeat(70));
  
  try {

    // ===== STEP 0: Initialize Arcium Computation Definition =====
    console.log("\n" + "▶".repeat(35));
    console.log("STEP 0: INITIALIZE ARCIUM");
    console.log("▶".repeat(35));
    
    await initValidateAnswerCompDef(program, provider);
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // ===== SCENARIO: Create quiz and play =====
    
    const quizName = "Solana Basics Quiz";
    const questionCount = 3;
    const rewardAmount = 0.01 * LAMPORTS_PER_SOL; // 0.01 SOL
    const uniqueId = Math.floor(Math.random() * 255);
    
    // Questions (stored in database, not onchain):
    const questions = [
      {
        text: "What is Solana's consensus mechanism?",
        options: ["Proof of Work", "Proof of History", "Proof of Stake", "Delegated PoS"],
        correctAnswer: 1 // B
      },
      {
        text: "What language are Solana programs written in?",
        options: ["JavaScript", "Python", "Rust", "Go"],
        correctAnswer: 2 // C
      },
      {
        text: "What is the native token of Solana?",
        options: ["SOL", "ETH", "BTC", "USDC"],
        correctAnswer: 0 // A
      }
    ];
    
    // Step 1: Create quiz
    console.log("\n" + "▶".repeat(35));
    console.log("STEP 1: CREATE QUIZ");
    console.log("▶".repeat(35));
    
    const quizSetPda = await createQuizSet(
      program,
      provider,
      quizName,
      questionCount,
      rewardAmount,
      uniqueId
    );
    
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Step 2: Add encrypted questions
    console.log("\n" + "▶".repeat(35));
    console.log("STEP 2: ADD ENCRYPTED ANSWERS");
    console.log("▶".repeat(35));
    
    for (let i = 0; i < questions.length; i++) {
      await addEncryptedQuestion(
        program,
        provider,
        quizSetPda,
        i + 1,
        questions[i].correctAnswer
      );
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    
    // Check quiz status
    await checkQuizStatus(program, quizSetPda);
    
    // Step 3: Player submits answers
    console.log("\n" + "▶".repeat(35));
    console.log("STEP 3: PLAYER SUBMITS ANSWERS");
    console.log("▶".repeat(35));
    
    // Simulate player answering all questions correctly
    const playerAnswers = [1, 2, 0]; // B, C, A (all correct)
    
    for (let i = 0; i < playerAnswers.length; i++) {
      console.log(`\n📝 Question ${i + 1}: ${questions[i].text}`);
      console.log(`   Options: ${questions[i].options.join(", ")}`);
      
      await validateAnswer(
        program,
        provider,
        quizSetPda,
        i + 1,
        playerAnswers[i]
      );
      
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
    
    // Step 4: Check if player won
    console.log("\n" + "▶".repeat(35));
    console.log("STEP 4: CHECK RESULTS");
    console.log("▶".repeat(35));
    
    const finalStatus = await checkQuizStatus(program, quizSetPda);
    
    // Step 5: Claim reward if won
    if (finalStatus.correctAnswersCount === questionCount) {
      console.log("\n" + "▶".repeat(35));
      console.log("STEP 5: CLAIM REWARD");
      console.log("▶".repeat(35));
      
      await claimReward(program, provider, quizSetPda);
      await checkQuizStatus(program, quizSetPda);
      
      console.log("\n🎉 CONGRATULATIONS! YOU WON THE QUIZ! 🎉");
    } else {
      console.log("\n❌ Quiz not completed or not the winner yet");
    }
    
    console.log("\n" + "=".repeat(70));
    console.log("✅ DEMO COMPLETED");
    console.log("=".repeat(70) + "\n");
    
  } catch (error: any) {
    console.error("\n" + "=".repeat(70));
    console.error("❌ ERROR");
    console.error("=".repeat(70));
    console.error(`\n${error.message}`);
    if (error.logs) {
      console.error("\nLogs:", error.logs);
    }
    console.error("\n" + "=".repeat(70) + "\n");
    process.exit(1);
  }
}

// Run
if (require.main === module) {
  main().then(
    () => process.exit(0),
    (error) => {
      console.error(error);
      process.exit(1);
    }
  );
}

export { 
  createQuizSet, 
  addEncryptedQuestion, 
  validateAnswer, 
  claimReward, 
  checkQuizStatus,
  encryptAnswer,
  getMXEPublicKeyWithRetry,
  initValidateAnswerCompDef
};
