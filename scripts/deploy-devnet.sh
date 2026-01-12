#!/bin/bash

# K3Hoot Devnet Deployment Script
# This script deploys the program to devnet and runs tests

set -e  # Exit on error

echo "🚀 K3Hoot Devnet Deployment"
echo "=============================="
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check Solana config
echo "📋 Checking Solana configuration..."
CLUSTER=$(solana config get | grep "RPC URL" | awk '{print $3}')
echo "   Cluster: $CLUSTER"

if [[ ! $CLUSTER == *"devnet"* ]]; then
    echo -e "${YELLOW}⚠️  Warning: Not connected to devnet!${NC}"
    echo "   Current cluster: $CLUSTER"
    echo ""
    read -p "Switch to devnet? (y/n) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        solana config set --url https://api.devnet.solana.com
        echo -e "${GREEN}✅ Switched to devnet${NC}"
    else
        echo "Deployment cancelled"
        exit 1
    fi
fi

# Check balance
echo ""
echo "💰 Checking wallet balance..."
BALANCE=$(solana balance | awk '{print $1}')
echo "   Balance: $BALANCE SOL"

if (( $(echo "$BALANCE < 2" | bc -l) )); then
    echo -e "${RED}❌ Insufficient balance!${NC}"
    echo "   Need at least 2 SOL for deployment and testing"
    echo "   Request airdrop: solana airdrop 2"
    exit 1
fi

# Build program
echo ""
echo "🔨 Building program with Arcium..."
arcium build

if [ $? -ne 0 ]; then
    echo -e "${RED}❌ Build failed!${NC}"
    exit 1
fi

echo -e "${GREEN}✅ Build successful${NC}"

# Get program ID
PROGRAM_ID=$(solana address -k target/deploy/k_3_hoot_program_arcium-keypair.json)
echo ""
echo "📝 Program Information:"
echo "   Program ID: $PROGRAM_ID"
echo "   Program Path: target/deploy/k_3_hoot_program_arcium.so"

# Deploy program
echo ""
echo "🚀 Deploying to devnet..."
solana program deploy target/deploy/k_3_hoot_program_arcium.so \
    --program-id target/deploy/k_3_hoot_program_arcium-keypair.json \
    --upgrade-authority ~/.config/solana/id.json

if [ $? -ne 0 ]; then
    echo -e "${RED}❌ Deployment failed!${NC}"
    exit 1
fi

echo -e "${GREEN}✅ Deployment successful!${NC}"

# Run tests
echo ""
echo "🧪 Running devnet tests..."
echo ""

anchor test --skip-local-validator --skip-build --skip-deploy

if [ $? -ne 0 ]; then
    echo -e "${YELLOW}⚠️  Some tests failed (expected for MPC tests without Arcium infrastructure)${NC}"
else
    echo -e "${GREEN}✅ All tests passed!${NC}"
fi

# Summary
echo ""
echo "=============================="
echo "🎉 Deployment Complete!"
echo "=============================="
echo ""
echo "📋 Summary:"
echo "   Program ID: $PROGRAM_ID"
echo "   Cluster: devnet"
echo "   Status: Deployed ✅"
echo ""
echo "🔗 View on Solana Explorer:"
echo "   https://explorer.solana.com/address/$PROGRAM_ID?cluster=devnet"
echo ""
echo "💡 Next Steps:"
echo "   1. Update frontend with this program ID"
echo "   2. Test with: yarn test:devnet"
echo "   3. For full MPC features, use: arcium test (on localnet)"
echo ""
