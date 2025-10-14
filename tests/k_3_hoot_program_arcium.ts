import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { K3HootProgramArcium } from "../target/types/k_3_hoot_program_arcium";
import { PublicKey, Keypair, SystemProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { expect } from "chai";
import { BN } from "@coral-xyz/anchor";
import {
  awaitComputationFinalization,
  getClusterAccAddress,
  getCompDefAccOffset,
  getArciumProgAddress,
  buildFinalizeCompDefTx,
  RescueCipher,
  deserializeLE,
  getMXEAccAddress,
  getMempoolAccAddress,
  getCompDefAccAddress,
  getExecutingPoolAccAddress,
  x25519,
  getComputationAccAddress,
  getArciumAccountBaseSeed,
  getMXEPublicKey,
} from "@arcium-hq/client";
import { randomBytes } from "crypto";
import * as fs from "fs";
import * as os from "os";

/**
 * K-3-HOOT Quiz Game Tests with Arcium MPC
 * Following Arcium official pattern from examples repo
 */

function readKpJson(path: string): Keypair {
  const file = fs.readFileSync(path);
  return Keypair.fromSecretKey(new Uint8Array(JSON.parse(file.toString())));
}

// Hardcoded MXE x25519 public key extracted from devnet MXE account HxgVGPskCXj7U6PQsxUHdrk69TWECGW53LVdcxQkp77N
const HARDCODED_MXE_PUBKEY = new Uint8Array([
  103, 26, 85, 250, 179, 159, 17, 117, 1, 133, 226, 111, 196, 140, 140, 118,
  104, 193, 98, 208, 81, 170, 3, 69, 124, 138, 230, 86, 134, 144, 141, 144
]);

async function getMXEPublicKeyWithRetry(
  provider: anchor.AnchorProvider,
  programId: PublicKey,
  maxRetries: number = 3,
  retryDelayMs: number = 500
): Promise<Uint8Array> {
  // Try to fetch from chain first
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const mxePublicKey = await getMXEPublicKey(provider, programId);
      if (mxePublicKey) {
        console.log("✅ Fetched MXE public key from chain");
        return mxePublicKey;
      }
    } catch (error) {
      if (attempt === maxRetries) {
        console.log("⚠️  Using hardcoded MXE public key");
        return HARDCODED_MXE_PUBKEY;
      }
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }

  return HARDCODED_MXE_PUBKEY;
}

describe("k_3_hoot_program_arcium - Arcium MPC Integration", () => {
  const owner = readKpJson(`${os.homedir()}/.config/solana/id.json`);

  anchor.setProvider(anchor.AnchorProvider.env());
  const program = anchor.workspace.K3HootProgramArcium as Program<K3HootProgramArcium>;
  const provider = anchor.getProvider() as anchor.AnchorProvider;

  const CLUSTER_OFFSET = 1078779259; // Devnet cluster
  const clusterAccount = getClusterAccAddress(CLUSTER_OFFSET);
  
  const uniqueId = Math.floor(Math.random() * 256);
  let quizSetPda: PublicKey;
  let vaultPda: PublicKey;

  type Event = anchor.IdlEvents<(typeof program)["idl"]>;
  const awaitEvent = async <E extends keyof Event>(
    eventName: E,
    timeoutMs = 60000
  ): Promise<Event[E]> => {
    let listenerId: number;
    let timeoutId: NodeJS.Timeout;
    const event = await new Promise<Event[E]>((res, rej) => {
      listenerId = program.addEventListener(eventName as any, (event) => {
        if (timeoutId) clearTimeout(timeoutId);
        res(event);
      });
      timeoutId = setTimeout(() => {
        program.removeEventListener(listenerId);
        rej(new Error(`Event ${eventName} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });
    await program.removeEventListener(listenerId);
    return event;
  };

  before(async () => {
    console.log("\n🔧 Test Setup");
    console.log("=".repeat(50));
    console.log(`Owner: ${owner.publicKey.toString()}`);
    
    const balance = await provider.connection.getBalance(owner.publicKey);
    console.log(`Balance: ${balance / LAMPORTS_PER_SOL} SOL`);
    
    // Calculate PDAs
    [quizSetPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("quiz_set"), owner.publicKey.toBuffer(), Buffer.from([uniqueId])],
      program.programId
    );
    
    [vaultPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), quizSetPda.toBuffer()],
      program.programId
    );
    
    console.log(`Quiz PDA: ${quizSetPda.toString()}`);
    console.log(`Vault PDA: ${vaultPda.toString()}`);
  });

  async function initValidateAnswerCompDef(
    program: Program<K3HootProgramArcium>,
    owner: Keypair,
    offchainSource: boolean = false
  ): Promise<string> {
    const baseSeedCompDefAcc = getArciumAccountBaseSeed("ComputationDefinitionAccount");
    const offset = getCompDefAccOffset("validate_answer");
    
    const compDefPDA = PublicKey.findProgramAddressSync(
      [baseSeedCompDefAcc, program.programId.toBuffer(), offset],
      getArciumProgAddress()
    )[0];
    
    console.log("Validate Answer CompDef PDA:", compDefPDA.toBase58());
    
    try {
      await program.account.computationDefinitionAccount.fetch(compDefPDA);
      console.log("✅ Validate Answer CompDef already initialized");
      return "Already Initialized";
    } catch (e) {
      console.log("⚙️  Initializing Validate Answer CompDef...");
    }
    
    const sig = await program.methods
      .initValidateAnswerCompDef()
      .accounts({
        compDefAccount: compDefPDA,
        payer: owner.publicKey,
        mxeAccount: getMXEAccAddress(program.programId),
      })
      .rpc({ commitment: "confirmed" });
    
    if (!offchainSource) {
      console.log("📝 Finalizing Validate Answer CompDef...");
      const finalizeTx = await buildFinalizeCompDefTx(
        provider,
        Buffer.from(offset).readUInt32LE(),
        program.programId
      );
      const latestBlockhash = await provider.connection.getLatestBlockhash();
      finalizeTx.recentBlockhash = latestBlockhash.blockhash;
      finalizeTx.lastValidBlockHeight = latestBlockhash.lastValidBlockHeight;
      finalizeTx.sign(owner);
      await provider.sendAndConfirm(finalizeTx, [owner], { commitment: "confirmed" });
      console.log("✅ Validate Answer CompDef finalized");
    }
    
    return sig;
  }

  it("Should initialize computation definition", async () => {
    console.log("\n📝 Step 1: Initializing Computation Definition");
    const sig = await initValidateAnswerCompDef(program, owner, false);
    console.log(`Transaction: ${sig}`);
  });

  it("Should create quiz with encrypted answers", async () => {
    console.log("\n🎯 Step 2: Creating Quiz with Encrypted Answers");
    
    // Get MXE public key for encryption
    const mxePublicKey = await getMXEPublicKeyWithRetry(provider, program.programId);
    console.log(`MXE x25519 pubkey: ${Buffer.from(mxePublicKey).toString('hex').slice(0, 32)}...`);
    
    // Setup encryption
    const privateKey = x25519.utils.randomSecretKey();
    const publicKey = x25519.getPublicKey(privateKey);
    const sharedSecret = x25519.getSharedSecret(privateKey, mxePublicKey);
    const cipher = new RescueCipher(sharedSecret);
    
    // Create quiz
    const quizName = "Solana Quiz";
    const questionCount = 3;
    const rewardAmount = new BN(0.1 * LAMPORTS_PER_SOL);
    
    const createTx = await program.methods
      .createQuizSet(quizName, questionCount, uniqueId, rewardAmount)
      .accountsPartial({
        quizSet: quizSetPda,
        authority: owner.publicKey,
      })
      .signers([owner])
      .rpc();
    
    console.log(`✅ Quiz created: ${createTx.slice(0, 16)}...`);
    
    // Encrypt and add questions
    const correctAnswers = [1, 2, 0]; // B, C, A
    
    for (let i = 0; i < correctAnswers.length; i++) {
      const questionIndex = i + 1;
      const correctAnswer = correctAnswers[i];
      
      // Encrypt answer
      const plaintext = [BigInt(correctAnswer)];
      const nonce = randomBytes(16);
      const ciphertext = cipher.encrypt(plaintext, nonce);
      
      const [questionBlockPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("question_block"), quizSetPda.toBuffer(), Buffer.from([questionIndex])],
        program.programId
      );
      
      // Pad to 32 bytes
      const padTo32 = (data: any): number[] => {
        const padded = new Uint8Array(32);
        if (Array.isArray(data)) {
          if (data.length > 0 && Array.isArray(data[0])) {
            const flat = (data as number[][]).flatMap(arr => arr);
            padded.set(new Uint8Array(flat).slice(0, 32));
          } else {
            padded.set(new Uint8Array(data as number[]).slice(0, 32));
          }
        } else {
          padded.set(new Uint8Array(data).slice(0, 32));
        }
        return Array.from(padded);
      };
      
      const nonceToU128 = (nonce: Uint8Array): BN => {
        return new BN(deserializeLE(nonce).toString());
      };
      
      const addTx = await program.methods
        .addEncryptedQuestionBlock(
          questionIndex,
          padTo32(ciphertext),
          padTo32(publicKey),
          nonceToU128(nonce)
        )
        .accountsPartial({
          questionBlock: questionBlockPda,
          quizSet: quizSetPda,
          authority: owner.publicKey,
        })
        .signers([owner])
        .rpc();
      
      console.log(`   Q${questionIndex}: ${String.fromCharCode(65 + correctAnswer)} encrypted - ${addTx.slice(0, 16)}...`);
    }
    
    const quizState = await program.account.quizSet.fetch(quizSetPda);
    expect(quizState.isInitialized).to.equal(true);
    console.log("✅ All questions encrypted and stored");
  });

  it("Should validate answer using Arcium MPC", async () => {
    console.log("\n🎲 Step 3: Validating Answer with MPC");
    
    const mxePublicKey = await getMXEPublicKeyWithRetry(provider, program.programId);
    const privateKey = x25519.utils.randomSecretKey();
    const publicKey = x25519.getPublicKey(privateKey);
    const sharedSecret = x25519.getSharedSecret(privateKey, mxePublicKey);
    const cipher = new RescueCipher(sharedSecret);
    
    const questionIndex = 1;
    const userAnswer = 1; // B (correct!)
    
    // Encrypt user's answer
    const plaintext = [BigInt(userAnswer)];
    const nonce = randomBytes(16);
    const ciphertext = cipher.encrypt(plaintext, nonce);
    
    const [questionBlockPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("question_block"), quizSetPda.toBuffer(), Buffer.from([questionIndex])],
      program.programId
    );
    
    const padTo32 = (data: any): number[] => {
      const padded = new Uint8Array(32);
      if (Array.isArray(data)) {
        if (data.length > 0 && Array.isArray(data[0])) {
          const flat = (data as number[][]).flatMap(arr => arr);
          padded.set(new Uint8Array(flat).slice(0, 32));
        } else {
          padded.set(new Uint8Array(data as number[]).slice(0, 32));
        }
      } else {
        padded.set(new Uint8Array(data).slice(0, 32));
      }
      return Array.from(padded);
    };
    
    const computationOffset = new BN(randomBytes(8));
    
    const tx = await program.methods
      .validateAnswerOnchain(
        computationOffset,
        padTo32(ciphertext),
        padTo32(publicKey),
        new BN(deserializeLE(nonce).toString()),
        questionIndex
      )
      .accountsPartial({
        payer: owner.publicKey,
        questionBlock: questionBlockPda,
        quizSet: quizSetPda,
        computationAccount: getComputationAccAddress(program.programId, computationOffset),
        clusterAccount: clusterAccount,
        mxeAccount: getMXEAccAddress(program.programId),
        mempoolAccount: getMempoolAccAddress(program.programId),
        executingPool: getExecutingPoolAccAddress(program.programId),
        compDefAccount: getCompDefAccAddress(
          program.programId,
          Buffer.from(getCompDefAccOffset("validate_answer")).readUInt32LE()
        ),
      })
      .signers([owner])
      .rpc({ commitment: "confirmed" });
    
    console.log(`✅ Validation queued: ${tx.slice(0, 16)}...`);
    console.log("⏳ Waiting for MPC computation...");
    
    const finalizeSig = await awaitComputationFinalization(
      provider,
      computationOffset,
      program.programId,
      "confirmed"
    );
    console.log(`✅ Computation finalized: ${finalizeSig.slice(0, 16)}...`);
    
    const quizState = await program.account.quizSet.fetch(quizSetPda);
    console.log(`   Correct answers: ${quizState.correctAnswersCount}/${quizState.questionCount}`);
    expect(quizState.correctAnswersCount).to.be.greaterThan(0);
  });

  it("Should allow winner to claim reward", async function() {
    console.log("\n🏆 Step 4: Claiming Reward");
    
    const quizState = await program.account.quizSet.fetch(quizSetPda);
    
    if (!quizState.winner) {
      console.log("⏭️  Skipping - need all correct answers to win");
      this.skip();
      return;
    }
    
    const balanceBefore = await provider.connection.getBalance(owner.publicKey);
    
    const tx = await program.methods
      .claimReward()
      .accountsPartial({
        quizSet: quizSetPda,
        claimer: owner.publicKey,
      })
      .signers([owner])
      .rpc();
    
    const balanceAfter = await provider.connection.getBalance(owner.publicKey);
    const rewardReceived = (balanceAfter - balanceBefore) / LAMPORTS_PER_SOL;
    
    console.log(`✅ Reward claimed: ${tx.slice(0, 16)}...`);
    console.log(`   Received: ${rewardReceived} SOL`);
    expect(rewardReceived).to.be.greaterThan(0);
  });
});
