/**
 * 🔐 Arcium Encryption Demo for K3Hoot Quiz
 * 
 * This example demonstrates how to:
 * 1. Create encryption context with MXE cluster
 * 2. Encrypt quiz answers (A/B/C/D)
 * 3. Decrypt values for verification
 * 4. Use encrypted data in Solana transactions
 */

import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { K3HootProgramArcium } from "../target/types/k_3_hoot_program_arcium";
import { PublicKey, Keypair } from "@solana/web3.js";
import {
  createEncryptionContext,
  encryptQuizAnswer,
  encryptQuizQuestion,
  decryptValues,
  answerToLetter,
  letterToAnswer,
  EncryptionContext,
  padTo32Bytes,
} from "../tests/utils/arcium-encryption";
import * as fs from "fs";
import * as os from "os";

// Setup
function readKpJson(path: string): Keypair {
  const file = fs.readFileSync(path);
  return Keypair.fromSecretKey(new Uint8Array(JSON.parse(file.toString())));
}

async function main() {
  console.log("\n🔐 Arcium Encryption Demo for K3Hoot");
  console.log("=".repeat(60));

  // Initialize Anchor
  const owner = readKpJson(`${os.homedir()}/.config/solana/id.json`);
  anchor.setProvider(anchor.AnchorProvider.env());
  const program = anchor.workspace.K3HootProgramArcium as Program<K3HootProgramArcium>;
  const provider = anchor.getProvider() as anchor.AnchorProvider;

  console.log(`\n📡 Connected to: ${provider.connection.rpcEndpoint}`);
  console.log(`👤 Owner: ${owner.publicKey.toString()}`);

  // ========================================
  // Demo 1: Basic Encryption
  // ========================================
  console.log("\n\n📚 Demo 1: Basic Quiz Answer Encryption");
  console.log("-".repeat(60));

  // Create encryption context (does x25519 key exchange with MXE)
  const ctx = await createEncryptionContext(provider, program.programId);
  console.log("✅ Encryption context created");
  console.log(`   MXE Public Key: ${Buffer.from(ctx.mxePublicKey).toString('hex').slice(0, 32)}...`);
  console.log(`   Your Public Key: ${Buffer.from(ctx.publicKey).toString('hex').slice(0, 32)}...`);

  // Encrypt answer "B" (index 1)
  const correctAnswer = 1; // B
  const encrypted = encryptQuizAnswer(ctx, correctAnswer);
  
  console.log(`\n🔒 Encrypted Answer: ${answerToLetter(correctAnswer)}`);
  console.log(`   Ciphertext (hex): ${Buffer.from(encrypted.ciphertext).toString('hex').slice(0, 32)}...`);
  console.log(`   Nonce: ${encrypted.nonce.toString()}`);

  // Decrypt to verify (only possible with the same keys)
  const decrypted = decryptValues(ctx, encrypted.ciphertext, encrypted.nonceBytes);
  console.log(`\n🔓 Decrypted Answer: ${answerToLetter(Number(decrypted[0]))}`);
  console.log(`   Original: ${answerToLetter(correctAnswer)}`);
  console.log(`   Match: ${Number(decrypted[0]) === correctAnswer ? "✅" : "❌"}`);

  // ========================================
  // Demo 2: Encrypt Multiple Questions
  // ========================================
  console.log("\n\n📚 Demo 2: Encrypt Quiz Questions (A, B, C, D)");
  console.log("-".repeat(60));

  const answers = [
    { question: "What is Solana's consensus?", answer: "C", index: 2 }, // Proof of History
    { question: "Solana's native token?", answer: "B", index: 1 },      // SOL
    { question: "Anchor framework language?", answer: "A", index: 0 },  // Rust
  ];

  const encryptedQuestions = [];

  for (const qa of answers) {
    const { encrypted } = await encryptQuizQuestion(
      provider,
      program.programId,
      qa.index
    );
    
    encryptedQuestions.push({
      question: qa.question,
      encrypted,
      correctAnswer: qa.answer,
    });
    
    console.log(`\nQ: ${qa.question}`);
    console.log(`   Correct Answer: ${qa.answer}`);
    console.log(`   Ciphertext: ${Buffer.from(encrypted.ciphertext).toString('hex').slice(0, 32)}...`);
  }

  // ========================================
  // Demo 3: User Answer Submission
  // ========================================
  console.log("\n\n📚 Demo 3: User Submitting Encrypted Answer");
  console.log("-".repeat(60));

  // Simulate user answering question 1 with answer "C"
  const userAnswer = letterToAnswer("C");
  console.log(`User selects: ${answerToLetter(userAnswer)}`);

  // User encrypts their answer (same encryption context)
  const userEncrypted = encryptQuizAnswer(ctx, userAnswer);
  console.log(`\n🔐 User's encrypted answer ready for submission`);
  console.log(`   Ciphertext: ${Buffer.from(userEncrypted.ciphertext).toString('hex').slice(0, 32)}...`);
  console.log(`   Public Key: ${Buffer.from(userEncrypted.publicKey).toString('hex').slice(0, 32)}...`);
  console.log(`   Nonce: ${userEncrypted.nonce.toString()}`);

  // ========================================
  // Demo 4: How MPC Validates Answers
  // ========================================
  console.log("\n\n📚 Demo 4: MPC Validation Process");
  console.log("-".repeat(60));

  console.log(`
🔒 Privacy-Preserving Validation:

1️⃣  Quiz Creator encrypts correct answer:
   ✓ Encrypted answer stored on-chain
   ✓ Nobody can see the correct answer (not even you!)

2️⃣  User encrypts their answer:
   ✓ User's answer encrypted client-side
   ✓ Answer never exposed as plaintext

3️⃣  MPC Computation (Arcium):
   ✓ Both ciphertexts sent to MPC cluster
   ✓ Comparison happens in encrypted space
   ✓ Result (true/false) returned as plaintext

4️⃣  Smart Contract receives result:
   ✓ Updates user's score
   ✓ Awards winner if all correct
   ✓ Original answers remain private!

🎯 Key Benefit: Zero-knowledge validation!
   Neither the blockchain nor anyone watching can see:
   - The correct answer
   - The user's answer
   - Only the result (correct/incorrect)
  `);

  // ========================================
  // Demo 5: Data Format for Solana
  // ========================================
  console.log("\n\n📚 Demo 5: Solana Transaction Format");
  console.log("-".repeat(60));

  console.log(`
When calling Solana instructions, use this format:

\`\`\`typescript
// Example: add_encrypted_question_block
await program.methods
  .addEncryptedQuestionBlock(
    questionIndex,              // u8: 1, 2, 3...
    encrypted.ciphertext,       // [u8; 32]: encrypted answer
    encrypted.publicKey,        // [u8; 32]: x25519 public key
    encrypted.nonce             // u128: encryption nonce
  )
  .rpc();

// Example: validate_answer_onchain
await program.methods
  .validateAnswerOnchain(
    computationOffset,          // u64: unique computation ID
    userEncrypted.ciphertext,   // [u8; 32]: user's encrypted answer
    userEncrypted.publicKey,    // [u8; 32]: user's x25519 public key
    userEncrypted.nonce,        // u128: user's nonce
    questionIndex               // u8: which question
  )
  .rpc();
\`\`\`

All arrays must be exactly 32 bytes (padded)!
  `);

  console.log("\n✅ Demo Complete!");
  console.log("\n💡 Next Steps:");
  console.log("   1. Run tests: yarn test");
  console.log("   2. Check examples in tests/k_3_hoot_program_arcium.ts");
  console.log("   3. Read Arcium docs: https://docs.arcium.com\n");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\n❌ Error:", error);
    process.exit(1);
  });

