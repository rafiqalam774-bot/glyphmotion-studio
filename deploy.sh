#!/data/data/com.termux/files/usr/bin/bash
# GlyphMotion Studio: one-command deploy to GitHub Pages from Termux.
#   bash deploy.sh          first time: installs tools, sets up your store + signing key, creates the repo, turns on Pages
#   bash deploy.sh          later: publishes your latest changes
#   bash deploy.sh --setup  change prices / payment details / contact, then publish
set -e
cd "$(dirname "$0")"
REPO="${REPO:-glyphmotion-studio}"

echo "▶ Checking tools (git, gh, nodejs)…"
for p in git gh node; do command -v $p >/dev/null 2>&1 || NEED=1; done
if [ -n "$NEED" ]; then pkg install -y git gh nodejs; fi

if [ ! -f "$HOME/.glyphmotion/license-private.pem" ] || ! grep -q '"kty"' js/config.js; then
  echo "▶ Creating your licence signing key…"
  node tools/keygen.mjs init
fi
if [ "$1" = "--setup" ] || ! grep -qE '"(payId|payLink|easypaisa|nayapay|sadapay)":"[^"]+' js/config.js; then
  node tools/setup.mjs
fi

if ! gh auth status >/dev/null 2>&1; then
  echo "▶ Log in to GitHub (choose GitHub.com → HTTPS → Login with a web browser)"
  gh auth login -h github.com -p https -w
fi
gh auth setup-git >/dev/null 2>&1 || true
OWNER="$(gh api user -q .login)"
git config user.name  >/dev/null 2>&1 || git config user.name "$OWNER"
git config user.email >/dev/null 2>&1 || git config user.email "$OWNER@users.noreply.github.com"

[ -d .git ] || git init -q -b main
touch .nojekyll
git add -A
git commit -qm "GlyphMotion Studio update $(date +%F_%H%M)" || echo "  (nothing new to commit)"

if ! gh repo view "$OWNER/$REPO" >/dev/null 2>&1; then
  echo "▶ Creating public repo $OWNER/$REPO…"
  gh repo create "$REPO" --public --source=. --remote=origin --push
  echo "▶ Turning on GitHub Pages…"
  gh api -X POST "repos/$OWNER/$REPO/pages" -f "build_type=legacy" -f "source[branch]=main" -f "source[path]=/" >/dev/null || true
else
  git remote get-url origin >/dev/null 2>&1 || git remote add origin "https://github.com/$OWNER/$REPO.git"
  git push -q -u origin main
fi

URL="https://$OWNER.github.io/$REPO/"
echo ""
echo "✅ Done. Your app will be live in 1–2 minutes at:"
echo "   $URL"
echo ""
echo "To sell a licence:  node tools/keygen.mjs issue buyer@email.com"
