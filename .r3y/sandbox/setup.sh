# Installs what this project's agents need in r3y's sandbox (Linux). Runs once for each
# version of this file. It works on Ubuntu and has sudo.
set -euo pipefail
# A new sandbox runs apt-get itself at first, so wait for it to finish.
for i in $(seq 90); do sudo apt-get update -qq && break; sleep 2; done
sudo apt-get -o DPkg::Lock::Timeout=180 install -y -qq xz-utils libicu-dev >/dev/null
curl -fsSL https://nodejs.org/dist/v22.24.0/node-v22.24.0-linux-x64.tar.xz -o /tmp/node.tar.xz
sudo mkdir -p /opt/node22
sudo tar -xJf /tmp/node.tar.xz -C /opt/node22 --strip-components=1
# The C# reader and its tests need the .NET 8 SDK; without it those tests are skipped.
curl -fsSL https://dot.net/v1/dotnet-install.sh -o /tmp/dotnet-install.sh
bash /tmp/dotnet-install.sh --channel 8.0 --install-dir "$HOME/dotnet"
printf 'export PATH="$HOME/dotnet:$HOME/npm/bin:/opt/node22/bin:$PATH"\nexport DOTNET_ROOT="$HOME/dotnet" DOTNET_CLI_TELEMETRY_OPTOUT=1\n' | sudo tee /etc/profile.d/zz-r3y-tools.sh >/dev/null
. /etc/profile.d/zz-r3y-tools.sh
npm config set prefix "$HOME/npm"
# The version package.json names in packageManager.
npm install -g pnpm@10.33.2
node --version
pnpm --version
dotnet --version
