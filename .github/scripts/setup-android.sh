#!/usr/bin/env bash
# Installs the Android SDK platform, build-tools and NDK required by this project.
# Picks the highest available versions when the exact pinned versions are not in the
# SDK repository, and exports COMPILE_SDK / NDK_VERSION for the Gradle build.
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

"$SDKMGR" --list > /tmp/sdk-packages.txt 2>&1 || true

echo "=== installed packages ==="
grep -E '^\s+(platforms;android-|ndk;|build-tools;|cmake;)' /tmp/sdk-packages.txt | awk '{print $1}' | sort -u || true
echo "=== available platforms ==="
PLATFORMS="$(grep -Eo 'platforms;android-[0-9]+' /tmp/sdk-packages.txt | sed 's/.*android-//' | sort -n -u || true)"
echo "$PLATFORMS"
echo "=== available ndk ==="
NDKS="$(grep -Eo 'ndk;[0-9]+\.[0-9]+\.[0-9]+' /tmp/sdk-packages.txt | sed 's/ndk;//' | sort -V -u || true)"
echo "$NDKS"
echo "=== available build-tools ==="
BUILD_TOOLS="$(grep -Eo 'build-tools;[0-9]+\.[0-9]+\.[0-9]+' /tmp/sdk-packages.txt | sed 's/build-tools;//' | sort -V -u || true)"
echo "$BUILD_TOOLS"

pick_preferred() {
  local preferred="$1" candidates="$2" chosen=""
  if [ -n "$preferred" ] && echo "$candidates" | grep -qx "$preferred"; then
    chosen="$preferred"
  elif [ -n "$candidates" ]; then
    chosen="$(echo "$candidates" | tail -n1)"
  fi
  echo "$chosen"
}

COMPILE_SDK="$(pick_preferred 37 "$PLATFORMS")"
NDK_VERSION="$(pick_preferred 29.0.14206865 "$NDKS")"
BUILD_TOOLS_VERSION="$(pick_preferred "" "$BUILD_TOOLS")"

echo "Selected platform=$COMPILE_SDK ndk=$NDK_VERSION build-tools=$BUILD_TOOLS_VERSION"

PACKAGES=("platform-tools")
[ -n "$COMPILE_SDK" ] && PACKAGES+=("platforms;android-$COMPILE_SDK")
[ -n "$BUILD_TOOLS_VERSION" ] && PACKAGES+=("build-tools;$BUILD_TOOLS_VERSION")
[ -n "$NDK_VERSION" ] && PACKAGES+=("ndk;$NDK_VERSION")

"$SDKMGR" --install "${PACKAGES[@]}"

echo "=== installed after setup ==="
"$SDKMGR" --list_installed || true

# local.properties keeps Gradle from guessing an SDK location
echo "sdk.dir=$SDK" > local.properties

{
  echo "ANDROID_SDK_ROOT=$SDK"
  echo "ANDROID_HOME=$SDK"
  [ -n "$COMPILE_SDK" ] && echo "COMPILE_SDK=$COMPILE_SDK"
  [ -n "$NDK_VERSION" ] && echo "NDK_VERSION=$NDK_VERSION"
} >> "${GITHUB_ENV:-/dev/null}"
