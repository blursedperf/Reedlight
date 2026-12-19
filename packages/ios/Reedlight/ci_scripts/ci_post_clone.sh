#!/bin/sh
# Xcode Cloud runs this after cloning, before it builds: the page the app serves (Reedlight/Resources/app/) is
# git-ignored, so it is built here, as `npm run build -w @reedlight/ios` builds it on a Mac. Xcode Cloud finds this
# script because ci_scripts/ sits beside Reedlight.xcodeproj.
set -eu

cd "${CI_PRIMARY_REPOSITORY_PATH:?run by Xcode Cloud}"

# Node 24, as CI uses (Xcode Cloud's machines have Homebrew).
major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ "$major" -lt 24 ]; then
	brew install node@24
	PATH="$(brew --prefix node@24)/bin:$PATH"
	export PATH
fi
node --version

# Electron itself is not needed to build the page.
export ELECTRON_SKIP_BINARY_DOWNLOAD=1
npm ci --no-audit --no-fund
npm run build -w plugins
npm run build -w @reedlight/ios
test -f packages/ios/Reedlight/Resources/app/renderer/index.html
