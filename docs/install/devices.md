# Device Simulator toolchains

If you want visual specialists to test mobile apps on an Android emulator or an iOS simulator through T3 Code's Device Simulator, install your platform's SDK first and then enable device access during setup.

## Turn device access on

Run `holyagent setup pi` on the machine that runs your emulators or simulators and select **T3 Device Simulator**, or enable it directly from the command line:

```sh
holyagent setup pi --no-tui --device-access true
```

If you use T3 Code with Claude Code, Codex, or Antigravity instead of Pi, enable the `devices` setting group with `holyagent setup t3-code --settings devices` ([T3 Code settings](../guide/t3-code.md#t3-codes-own-settings)).

- Setup turns on T3 Code's device settings only after verifying that your emulator or simulator toolchain works.
- In interactive Pi setup, selecting **T3 Device Simulator** (or passing `--device-access true`) also authorizes setup to download missing Android `platform-tools` and `emulator` packages into a writable, already-licensed Android SDK.
- If you skip device access, any T3 device settings you already have stay untouched. `--dry-run` and `--non-interactive` never download packages or run installers.

## Android (Windows, macOS, and Linux)

1. **Install an Android SDK** using [Android Studio](https://developer.android.com/studio/install) or Google's command-line tools. Setup checks `ANDROID_HOME`, then `ANDROID_SDK_ROOT`, then Android Studio's default SDK folder, stopping at the first variable that is set.
2. **Create an Android Virtual Device (AVD)** with a system image in Android Studio's [Device Manager](https://developer.android.com/studio/run/managing-avds). Setup does not create virtual devices for you.
3. **Enable hardware acceleration:** WHPX on Windows, Hypervisor.Framework on macOS, or KVM on Linux ([Google's acceleration guide](https://developer.android.com/studio/run/emulator-acceleration)). Setup checks that acceleration is available, but it does not configure hypervisors or boot emulators.
4. **Install `ffmpeg` with `libx264`** so T3 Code's Device panel can stream the emulator screen ([T3 host prerequisites](https://github.com/pingdotgg/t3code/blob/v0.1.13/docs/user/devices.md#host-prerequisites)). Setup checks `SERVE_EMU_FFMPEG` first, then `PATH`.

### What setup can download for Android

When you authorize it on a supported host, setup uses either the [Google Android CLI](https://developer.android.com/tools/agents/android-cli/commands/sdk_install) (from its standard per-user path) or `sdkmanager` inside your Android SDK to install missing `platform-tools` and `emulator` packages. Setup never accepts licenses for you, adds custom repositories, updates already-installed packages, or asks for administrator rights.

- **If setup reports unaccepted licenses:** accept them in Android Studio's SDK Manager or run `sdkmanager --licenses`.
- **If setup reports Java errors:** point `JAVA_HOME` to a [compatible JDK](https://developer.android.com/build/jdks).

### Bootstrapping a fresh Windows x64 machine without Android Studio

1. Download the official Windows **Command-line Tools** ZIP from [Android Studio downloads](https://developer.android.com/studio#command-tools).
2. Unpack and verify it into the default SDK folder with setup:

   ```sh
   holyagent setup pi --device-access true --android-sdk-tools-zip "<absolute ZIP path>"
   ```

3. Run the `sdkmanager --licenses` command that setup prints (with a compatible JDK installed) and review Google's terms yourself.
4. Run `holyagent setup pi --device-access true` again to install `platform-tools` and `emulator` and verify the toolchain.

If you changed `PATH`, restart T3 Code's environment server, then open the Device panel and confirm that the emulator streams video.

## iOS (macOS)

1. Install full [Xcode](https://developer.apple.com/xcode/resources/). The standalone Command Line Tools package is not enough for simulators.
2. Open Xcode once to finish first-run setup and accept its license agreement.
3. Install an iOS simulator runtime under **Xcode → Settings → Components** ([Apple's guide](https://developer.apple.com/documentation/xcode/downloading-and-installing-additional-xcode-components)).

If you have multiple Xcode installations on your Mac, select the full version in **Xcode → Settings → Locations** or set `DEVELOPER_DIR`. Setup checks that active Xcode and an iOS runtime are present; it never signs in, downloads Xcode or runtimes, or boots simulators.
