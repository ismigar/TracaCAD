#!/usr/bin/env bash
set -euo pipefail
[[ "$RUNNER_ENVIRONMENT" = github-hosted && "$GITHUB_ACTIONS" = true && "$(uname -m)" = x86_64 ]]
original=$PWD
candidate=${1:-}
if [[ -n "$candidate" ]]; then
  candidate=$(realpath "$candidate")
  printf '%s  %s\n' '524407d03322f04cff71971e75230f3f451e4361508a2a9eba1dd9640e88c109' "$candidate" | sha256sum -c
fi
work=$(mktemp -d "$RUNNER_TEMP/traca-debian.XXXXXX")
cd "$work"
image=debian-12-genericcloud-amd64-20261209-2687.qcow2
curl -fsSL --retry 2 --max-time 240 --proto '=https' "https://cloud.debian.org/images/cloud/bookworm/20261209-2687/$image" -o base.qcow2
printf '%s  %s\n' 'b2d62a18c4b9101f7c554b23488933d8bd7dffcfc5c0da3126b541601381bab4cd63fd12c75b25dd1cd3fbbcc43a98f796815daedd8f0e73c96e504c047292ab' base.qcow2 | sha512sum -c
qemu-img create -f qcow2 -F qcow2 -b "$work/base.qcow2" disk.qcow2
qemu-img resize disk.qcow2 10G
ssh-keygen -q -t ed25519 -N '' -f client-key
ssh-keygen -q -t ed25519 -N '' -f vm-host-key
printf 'instance-id: tracacad-debian-smoke\nlocal-hostname: tracacad-debian\n' > meta-data
{
 printf '#cloud-config\nssh_deletekeys: false\nssh_keys:\n  ed25519_private: |\n'
 sed 's/^/    /' vm-host-key
 printf '\n  ed25519_public: %s\nusers:\n  - name: runner\n    lock_passwd: true\n    groups: [sudo]\n    sudo: ["ALL=(ALL) NOPASSWD:ALL"]\n    ssh_authorized_keys:\n      - %s\n' "$(cat vm-host-key.pub)" "$(cat client-key.pub)"
} > user-data
cloud-localds seed.img user-data meta-data
printf '[127.0.0.1]:22224 %s\n' "$(cat vm-host-key.pub)" > known-hosts
accel=(-accel tcg -cpu max)
if [[ -r /dev/kvm && -w /dev/kvm ]]; then accel=(-enable-kvm -cpu host); fi
qemu-system-x86_64 "${accel[@]}" -m 3100 -smp 2 \
 -drive file=disk.qcow2,if=virtio,format=qcow2 -drive file=seed.img,if=virtio,format=raw \
 -nic user,model=virtio-net-pci,hostfwd=tcp:127.0.0.1:22224-:22 -display none -serial file:guest.log >qemu.log 2>&1 &
vm=$!
trap 'kill "$vm" 2>/dev/null || true; if test -f qemu.log; then tail -20 qemu.log; fi; if test -f guest.log; then tail -35 guest.log; fi' EXIT
flags=(-i "$work/client-key" -o "UserKnownHostsFile=$work/known-hosts" -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=3)
for i in {1..125}; do
  kill -0 "$vm"
  if ssh -p 22224 "${flags[@]}" runner@127.0.0.1 'true' 2>/dev/null; then break; fi
  sleep 2
done
ssh -p 22224 "${flags[@]}" runner@127.0.0.1 'cloud-init status --wait; test "$( . /etc/os-release; echo "$ID $VERSION_ID" )" = "debian 12"; sudo apt-get -o Acquire::Retries=2 update && sudo apt-get install -y --no-install-recommends fuse libfuse2 libgtk-3-0 libnss3 libasound2 xvfb xauth libgbm1 libxss1 libxkbcommon0 dbus-x11 mesa-utils libgl1-mesa-dri libglib2.0-bin curl; test -c /dev/fuse; command -v fusermount'
(
 cd "$original"
 tar --exclude=.git -czf "$work/project.tar.gz" .
)
cp "$(command -v node)" "$work/node"
scp -P 22224 "${flags[@]}" "$work/project.tar.gz" "$work/node" runner@127.0.0.1:
if [[ -n "$candidate" ]]; then
  scp -P 22224 "${flags[@]}" "$candidate" runner@127.0.0.1:clean.AppImage
fi
ssh -p 22224 "${flags[@]}" runner@127.0.0.1 'set -eu
 mkdir -p ~/work/runner-temp ~/bin ~/source
 mv ~/node ~/bin/node
 chmod 700 ~/bin/node
 tar -xzf ~/project.tar.gz -C ~/source
 cd ~/source
 export PATH="$HOME/bin:$PATH" RUNNER_TEMP="$HOME/work/runner-temp" GITHUB_ACTIONS=true RUNNER_ENVIRONMENT=github-hosted TRACA_VERIFY_NORMAL=1
 if test -f "$HOME/clean.AppImage"; then export TRACA_TEST_LOCAL="$HOME/clean.AppImage"; fi
 export TRACA_VERIFY_SLOW_VM=1
 dbus-run-session -- bash -c "xvfb-run -a glxinfo -B; exec bash tools/desktop-packaging/verify-fuse-launch.sh"
'
