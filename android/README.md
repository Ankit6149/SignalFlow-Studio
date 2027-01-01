# SignalFlow Studio Android companion

This is an owner-only native Android prototype for a SignalFlow backend that
includes the workspace thoughts API. It uses the backend records directly.
Enter the HTTPS origin of the owner's Studio and unlock it in the app. The
owner key is used for the existing session exchange, and the resulting cookie
and unsaved input stay in memory for the running app. The in-app Lock action
clears this app's session. Closing the app process discards unsaved input.

The phone can save and reopen workspace thoughts, request an opportunity
evaluation, choose a direction, set up missing Voice, approve a text-only
plan, prepare, and review exact LinkedIn or X drafts. Manual edits retain their
typed text during refresh and conflict recovery. Ready Copy rechecks the
server's approved revision and text. The user copies and posts manually.

Use the web workspace for required media review and for repairing a partial
Voice profile. Revision history displays saved text and sequence, since the
current HTTP read does not include historical findings or decisions. Hosted
thoughts can be refreshed; device-only capture and offline sync are outside
this companion. An uncertain Save keeps the form and requires a list refresh
before the app offers another save.

## Build and test

Requirements are Java 21 with the compiler modules and keytool, Android API
35 `android.jar`, Android Build Tools 35.0.0, Bash, and zip. These scripts
use the supplied tools and do not download SDK packages.

```bash
android/test.sh

ANDROID_PLATFORM_JAR=/path/to/android-35/android.jar \
ANDROID_BUILD_TOOLS=/path/to/build-tools/35.0.0 \
  android/build-debug.sh /path/to/local/output
```

The build produces a local test APK for Android 8.0 or later, signs it with a
disposable debug signer, and verifies the signature and alignment. Each build
uses a fresh test signer. For replacements installed on a device, plan around
Android's same-signer update requirement. Keep the test signer local.

The Java tests use fake connections and exercise the origin, redirects, session
cookie handling, revision matching, and exact Copy text. A compiled and signed
APK is packaging evidence. Device UI, Android HTTP behavior, owner unlocking,
and cross-device workspace behavior still need a disposable acceptance run.

## Two-client acceptance

Use a desktop browser and a physical Android device with this APK against the
same disposable owner workspace. Use synthetic Voice and thoughts plus a
deterministic inference adapter. Verify Save on the phone and reopen on the
web. Select an angle, approve a text-only plan, and confirm both clients read
the same prepared revision. Try concurrent edits and check that the losing
client preserves typed text, then review and approve the winning revision.
Verify exact Copy in both clients and repeat after another edit to confirm
Copy is unavailable until the new revision is approved. Check the keyboard
and TalkBack on the phone during the run.
