#!/bin/bash

# List of program IDs to close
PROGRAMS=(
  "Cmh5PQpceyCrrJhN4oWsFgPEU5R3GuD7MQWDdxGeChvm"
  "EGCRqEPCaYrycdWrkRq5SX4QgdxXirjF2nqwEoHsSNWh"
)

KEYPAIR="/Users/saitamacoder/.config/solana/id.json"
CLUSTER="devnet"

echo "⚠️  WARNING: This will close all programs and they CANNOT be recreated!"
echo "Programs to close:"
for program in "${PROGRAMS[@]}"; do
  echo "  - $program"
done

echo ""
read -p "Are you sure? (yes/no): " confirm

if [ "$confirm" != "yes" ]; then
  echo "Aborted."
  exit 0
fi

echo ""
for program in "${PROGRAMS[@]}"; do
  echo "Closing $program..."
  solana program close $program \
    --keypair $KEYPAIR \
    --url $CLUSTER \
    --bypass-warning \
    2>&1 | head -3
  echo ""
done

echo "✅ Done! Check balance:"
solana balance --url $CLUSTER

