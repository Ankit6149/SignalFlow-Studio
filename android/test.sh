#!/usr/bin/env bash
set -euo pipefail

android_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
java_bin=${JAVA_BIN:-java}
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
android_source="$android_root/app/src/main/java/studio/signalflow/owner"

"$java_bin" -m jdk.compiler/com.sun.tools.javac.Main -d "$scratch" \
  "$android_source/OwnerTransport.java" "$android_source/ReviewRules.java" \
  "$android_root/tests/OwnerContractTest.java"
"$java_bin" -cp "$scratch" studio.signalflow.owner.OwnerContractTest
