#!/bin/bash

# K3Hoot Complete Workflow Demo Runner
# Tests full workflow: Create -> Answer -> Claim

set -e

echo "🎮 K3Hoot Complete Workflow Demo"
echo "=================================="
echo ""
echo "This demo shows:"
echo "  1. Create quiz with answer (A/B/C/D)"
echo "  2. User submits wrong answer"
echo "  3. User submits correct answer → Winner!"
echo "  4. Winner claims 0.1 SOL reward"
echo ""

# Check wallet
if [ ! -f ~/.config/solana/id.json ]; then
    echo "❌ Error: Wallet not found"
    exit 1
fi

# Check balance
BALANCE=$(solana balance --url devnet 2>/dev/null | awk '{print $1}')
echo "💰 Current Balance: $BALANCE SOL (devnet)"

if (( $(echo "$BALANCE < 0.5" | bc -l) )); then
    echo "⚠️  Low balance! Requesting airdrop..."
    solana airdrop 1 --url devnet
    echo ""
fi

# Export wallet
export ANCHOR_WALLET=~/.config/solana/id.json

# Run demo
echo "▶️  Starting complete workflow demo..."
echo ""
npx ts-node examples/complete-workflow.ts

echo ""
echo "✅ Complete workflow finished!"

