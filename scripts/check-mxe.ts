/**
 * Check MXE Account Status
 * 
 * Script để kiểm tra xem MXE account đã được initialize chưa
 * và hướng dẫn cách xử lý khi deploy
 */

import * as anchor from "@coral-xyz/anchor";
import { PublicKey, Connection, Keypair } from "@solana/web3.js";
import { getMXEAccAddress, getMXEPublicKey } from "@arcium-hq/client";
import * as fs from "fs";
import * as os from "os";

function readKpJson(path: string): Keypair {
  const file = fs.readFileSync(path);
  return Keypair.fromSecretKey(new Uint8Array(JSON.parse(file.toString())));
}

async function checkMXEAccount(programId: PublicKey, rpcUrl: string) {
  console.log("\n🔍 Checking MXE Account Status");
  console.log("=".repeat(60));
  
  const connection = new Connection(rpcUrl, "confirmed");
  const mxeAddress = getMXEAccAddress(programId);
  
  console.log(`Program ID: ${programId.toString()}`);
  console.log(`MXE Address: ${mxeAddress.toString()}`);
  console.log(`RPC: ${rpcUrl}`);
  
  try {
    // Check if account exists
    const accountInfo = await connection.getAccountInfo(mxeAddress);
    
    if (accountInfo === null) {
      console.log("\n❌ MXE Account NOT FOUND");
      console.log("   → Account needs to be initialized");
      console.log("   → Run: arcium deploy");
      return false;
    }
    
    console.log("\n✅ MXE Account EXISTS");
    console.log(`   Owner: ${accountInfo.owner.toString()}`);
    console.log(`   Data Length: ${accountInfo.data.length} bytes`);
    console.log(`   Lamports: ${accountInfo.lamports / 1e9} SOL`);
    
    // Try to fetch MXE public key
    try {
      const provider = new anchor.AnchorProvider(
        connection,
        new anchor.Wallet(Keypair.generate()), // Dummy wallet
        { commitment: "confirmed" }
      );
      
      const mxePubkey = await getMXEPublicKey(provider, programId);
      if (mxePubkey) {
        console.log(`\n✅ MXE x25519 Public Key: ${Buffer.from(mxePubkey).toString('hex')}`);
      }
    } catch (e) {
      console.log("\n⚠️  Could not fetch x25519 public key (account may not be fully initialized)");
    }
    
    console.log("\n💡 Status: MXE account is ready to use!");
    console.log("   → You can skip initialization step");
    console.log("   → Your program should work fine");
    
    return true;
    
  } catch (error: any) {
    console.log("\n❌ Error checking MXE account:");
    console.log(`   ${error.message}`);
    return false;
  }
}

async function main() {
  const args = process.argv.slice(2);
  
  // Try to read from Anchor.toml first
  let programId = "4cFJG9XUcYGmNG6H3xNASihZ8rR9TSfYZQaxPZUxZGMq"; // From Anchor.toml
  try {
    const anchorToml = fs.readFileSync("Anchor.toml", "utf-8");
    const match = anchorToml.match(/k_3_hoot_program_arcium = "([^"]+)"/);
    if (match) {
      programId = match[1];
    }
  } catch (e) {
    // Use default
  }
  
  let rpcUrl = "https://api.devnet.solana.com";
  
  // Parse arguments
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--program-id" && args[i + 1]) {
      programId = args[i + 1];
      i++;
    } else if (args[i] === "--rpc-url" && args[i + 1]) {
      rpcUrl = args[i + 1];
      i++;
    }
  }
  
  const programPubkey = new PublicKey(programId);
  const exists = await checkMXEAccount(programPubkey, rpcUrl);
  
  if (exists) {
    console.log("\n✅ Solution: Skip MXE initialization");
    console.log("   Your program is already deployed and MXE is ready!");
    console.log("\n📝 Next steps:");
    console.log("   1. Initialize computation definition:");
    console.log("      yarn test (will auto-init)");
    console.log("   2. Or manually:");
    console.log("      ts-node scripts/init-comp-def.ts");
  } else {
    console.log("\n⚠️  MXE account needs initialization");
    console.log("   But this should be done automatically by Arcium");
  }
  
  process.exit(exists ? 0 : 1);
}

main().catch((error) => {
  console.error("\n❌ Error:", error);
  process.exit(1);
});

