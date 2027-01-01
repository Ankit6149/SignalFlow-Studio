#!/usr/bin/env bash
set -euo pipefail

android_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
main="$android_root/app/src/main"
platform_jar=${ANDROID_PLATFORM_JAR:?Set ANDROID_PLATFORM_JAR to Android API 35 android.jar}
tools=${ANDROID_BUILD_TOOLS:?Set ANDROID_BUILD_TOOLS to the Android Build Tools 35.0.0 binary directory}
java_bin=${JAVA_BIN:-java}
keytool_bin=${KEYTOOL_BIN:-keytool}
output=${1:?Pass an output directory for the debug APK and local signing artifacts}
mkdir -p "$output"
output=$(cd -- "$output" && pwd)
work=$(mktemp -d "$output/signalflow-build.XXXXXX")
chmod 700 "$work"
mkdir -p "$work/classes" "$work/dex"

"$tools/aapt2" compile --dir "$main/res" -o "$work/resources.zip"
"$tools/aapt2" link -I "$platform_jar" --manifest "$main/AndroidManifest.xml" \
  -o "$work/base.apk" "$work/resources.zip"
mapfile -t sources < <(find "$main/java" -type f -name '*.java' | sort)
"$java_bin" -m jdk.compiler/com.sun.tools.javac.Main -source 8 -target 8 \
  -classpath "$platform_jar" -Xlint:all,-options,-deprecation -d "$work/classes" "${sources[@]}"
"$java_bin" -m jdk.jartool/sun.tools.jar.Main --create --file "$work/classes.jar" -C "$work/classes" .
"$tools/d8" --lib "$platform_jar" --min-api 26 --output "$work/dex" "$work/classes.jar"
zip -j "$work/base.apk" "$work/dex/classes.dex"
"$tools/zipalign" -p -f 4 "$work/base.apk" "$work/aligned.apk"

# Generated disposable debug signer. Its conventional password is a test setting.
"$keytool_bin" -genkeypair -alias signalflowdebug -keyalg RSA -keysize 2048 -validity 365 \
  -keystore "$work/debug-signing.p12" -storetype PKCS12 -storepass android -keypass android \
  -dname "CN=SignalFlow Local Test" -noprompt
"$tools/apksigner" sign --ks "$work/debug-signing.p12" --ks-key-alias signalflowdebug \
  --ks-pass pass:android --key-pass pass:android --out "$work/signalflow-owner-debug.apk" "$work/aligned.apk"
"$tools/apksigner" verify --verbose "$work/signalflow-owner-debug.apk"
"$tools/zipalign" -c 4 "$work/signalflow-owner-debug.apk"
"$tools/aapt2" dump badging "$work/signalflow-owner-debug.apk" | sed -n '1,9p'
printf 'Debug APK: %s\n' "$work/signalflow-owner-debug.apk"
