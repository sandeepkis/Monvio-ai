#!/usr/bin/env bash
# MONIVO — Server setup script
# Run once after unzipping: bash setup.sh
set -e

echo ""
echo "╔══════════════════════════════════════╗"
echo "║        MONIVO Setup                  ║"
echo "╚══════════════════════════════════════╝"
echo ""

# Check Node.js version
NODE_VER=$(node -e "process.exit(parseInt(process.versions.node) < 18 ? 1 : 0)" 2>&1 && echo "ok" || echo "fail")
if [ "$NODE_VER" != "ok" ]; then
  echo "ERROR: Node.js 18+ is required. Install from https://nodejs.org"
  exit 1
fi
echo "✓ Node.js $(node --version)"

# Create .env if it doesn't exist
if [ ! -f .env ]; then
  cp .env.example .env
  # Generate random JWT secrets
  JWT_S=$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")
  JWT_R=$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")
  sed -i "s/replace_with_64_random_chars_minimum_here_abc123/$JWT_S/" .env
  sed -i "s/replace_with_another_64_random_chars_xyz789/$JWT_R/" .env
  echo "✓ Created .env with auto-generated JWT secrets"
  echo ""
  echo "  ⚠  Edit .env and set DB_PASSWORD and FRONTEND_URL before starting"
  echo ""
else
  echo "✓ .env already exists"
fi

# Install dependencies
echo "Installing dependencies..."
npm ci --ignore-scripts
echo "✓ Dependencies installed"

# Build TypeScript
echo "Building..."
npm run build
echo "✓ Build complete"

echo ""
echo "══════════════════════════════════════"
echo "  Setup complete!"
echo ""
echo "  Next steps:"
echo "  1. Edit .env — set DB_PASSWORD and FRONTEND_URL"
echo "  2. Create the database:  createdb monivo"
echo "  3. Run database migrations:"
echo "     npx typeorm migration:run -d dist/database/data-source.js"
echo "  4. Start the server:"
echo "     node dist/main.js"
echo ""
echo "  Or with Docker (no manual steps):"
echo "     docker-compose up"
echo "══════════════════════════════════════"
echo ""
