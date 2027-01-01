#!/usr/bin/env bash
# Installs the Android SDK platform, build-tools and NDK required by this project.
# Newer SDK platforms are published on the preview channels first, so every install is
# retried on canary (channel 3) before falling back to the highest stable version.
# Exports COMPILE_SDK / NDK_VERSION for the Gradle build.
set -euo pipefail

SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-/usr/local/lib/android/sdk}}"
export ANDROID_SDK_ROOT="$SDK"
export ANDROID_HOME="$SDK"

SDKMGR="$(ls "$SDK"/cmdline-tools/*/bin/sdkmanager 2>/dev/null | head -n1 || true)"
if [ -z "$SDKMGR" ]; then
  echo "sdkmanager not found - bootstrapping commandline-tools"
  mkdir -p "$SDK/cmdline-tools"
  curl -fsSL -o /tmp/clt.zip https://dl.google.com/android/repository/commandlinetools-linux-13114758_latest.zip
  rm -rf /tmp/clt && mkdir -p /tmp/clt
  unzip -q /tmp/clt.zip -d /tmp/clt
  rm -rf "$SDK/cmdline-tools/latest"
  mv /tmp/clt/cmdline-tools "$SDK/cmdline-tools/latest"
  SDKMGR="$SDK/cmdline-tools/latest/bin/sdkmanager"
fi
echo "Using sdkmanager: $SDKMGR"
echo "SDK dir: $SDK"

"$SDKMGR" --version || true
yes | "$SDKMGR" --licenses > /dev/null 2>&1 || true
yes | "$SDKMGR" --channel=3 --licenses > /dev/null 2>&1 || true

"$SDKMGR" --list > /tmp/sdk-packages.txt 2>&1 || true

list_installed() { "$SDKMGR" --list_installed 2>/dev/null | awk '{print $1}'; }

echo "=== SDK dirs ==="
echo "platforms: $(ls "$SDK/platforms" 2>/dev/null | tr '\n' ' ')"
echo "ndk:       $(ls "$SDK/ndk" 2>/dev/null | tr '\n' ' ')"
echo "build-tools: $(ls "$SDK/build-tools" 2>/dev/null | tr '\n' ' ')"
echo "=== platform package ids in the repository index ==="
grep -Eo 'platforms;android-[0-9.]+' /tmp/sdk-packages.txt | sort -u || true

echo "=== available platforms ==="
grep -Eo 'platforms;android-[0-9.]+' /tmp/sdk-packages.txt | sed 's/.*android-//' | sort -V -u | tail -n 8 || true
echo "=== available ndk ==="
grep -Eo 'ndk;[0-9]+\.[0-9]+\.[0-9]+' /tmp/sdk-packages.txt | sed 's/ndk;//' | sort -V -u | tail -n 8 || true
echo "=== available build-tools ==="
grep -Eo 'build-tools;[0-9]+\.[0-9]+\.[0-9]+' /tmp/sdk-packages.txt | sed 's/build-tools;//' | sort -V -u | tail -n 5 || true

# install_with_channels <package>: try stable, then canary channel
install_with_channels() {
  local pkg="$1"
  if list_installed | grep -qx "$pkg"; then
    echo "$pkg already installed"
    return 0
  fi
  if ! "$SDKMGR" --install "$pkg" > /tmp/install.log 2>&1; then
    echo "--- stable channel install of $pkg failed:"
    tr '\r' '\n' < /tmp/install.log | grep -v '^\[' | tail -n 4 || true
    if "$SDKMGR" --channel=3 --install "$pkg" > /tmp/install.log 2>&1; then
      echo "installed $pkg (canary channel)"
      return 0
    fi
    echo "--- canary channel install of $pkg failed:"
    tr '\r' '\n' < /tmp/install.log | grep -v '^\[' | tail -n 4 || true
    echo "could not install $pkg"
    return 1
  fi
  echo "installed $pkg (stable)"
  return 0
}

echo "=== preinstalled packages ==="
list_installed | grep -E '^(platforms|ndk|build-tools|cmake|platform-tools)' | sort -u || true

install_with_channels "platform-tools" || true

# ---- SDK platform ----
# API levels >= 36 can be published as minor-versioned packages (android-36.1,
# android-37.0, ...), so probe those ids before the plain major ones.
COMPILE_SDK=""
for candidate in android-37.0 android-37 android-36.1 android-36 android-35 android-34; do
  if install_with_channels "platforms;$candidate"; then
    major="${candidate#android-}"
    COMPILE_SDK="${major%%.*}"
    break
  fi
done
if [ -z "$COMPILE_SDK" ]; then
  echo "ERROR: no usable Android SDK platform could be installed" >&2
  exit 1
fi

# ---- NDK (prefer the pinned 29.0.14206865, else newest available) ----
NDK_VERSION=""
NDK_CANDIDATES="$(
  {
    echo 29.0.14206865
    grep -Eo 'ndk;[0-9]+\.[0-9]+\.[0-9]+' /tmp/sdk-packages.txt | sed 's/ndk;//' | sort -Vr
  } | awk '!seen[$0]++'
)"
for candidate in $NDK_CANDIDATES; do
  if install_with_channels "ndk;$candidate"; then
    NDK_VERSION="$candidate"
    break
  fi
done
if [ -z "$NDK_VERSION" ]; then
  echo "ERROR: no usable Android NDK could be installed" >&2
  exit 1
fi

echo "=== installed after setup ==="
list_installed | grep -E '^(platforms|ndk|build-tools|cmake|platform-tools)' | sort -u || true

echo "Selected platform=$COMPILE_SDK ndk=$NDK_VERSION"

# local.properties keeps Gradle from guessing an SDK location
echo "sdk.dir=$SDK" > local.properties

{
  echo "ANDROID_SDK_ROOT=$SDK"
  echo "ANDROID_HOME=$SDK"
  echo "COMPILE_SDK=$COMPILE_SDK"
  echo "NDK_VERSION=$NDK_VERSION"
} >> "${GITHUB_ENV:-/dev/null}"
