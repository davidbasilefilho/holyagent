# Device Simulator toolchains

With T3 Code's Device Simulator, an agent can test your app on an Android emulator or an iOS simulator. This page covers what your machine needs first, and how much of it HolyAgent's setup does for you.

## Turn it on

Choose **T3 Device Simulator** in the setup screen on the computer that will run the devices, or run this there:

```sh
holyagent setup pi --no-tui --device-access true
```

Setup turns the device settings on only after it has checked that the tools work. Choosing the option also lets it download missing packages that your existing Android SDK supports.

- The option is shown even when something is missing, and it is never preselected.
- If you skip it, setup leaves your T3 device settings as they are.
- A run without the setup screen and without that flag can check a complete toolchain, but downloads nothing.
- `--dry-run` runs no toolchain commands, and `--non-interactive` never runs an installer.

## Android on Windows, macOS and Linux

**Get an SDK.** If you have none, [install Android Studio](https://developer.android.com/studio/install) and let its setup wizard add one, or install Google's command-line tools. Check Google's list of supported computers first, above all for Windows or Linux on ARM.

Setup looks for the SDK in `ANDROID_HOME`, then in `ANDROID_SDK_ROOT`, then in Android Studio's standard folder. It uses the first of these that is set, and does not try another one if that SDK is missing or incomplete.

**Create a virtual device.** In Android Studio's Device Manager, [create an Android Virtual Device](https://developer.android.com/studio/run/managing-avds) (AVD) and download its system image. Setup does not create one for you.

**Check hardware acceleration.** Setup checks that it finds the AVD and its image, and that the emulator reports acceleration it can use. If this fails, follow [Google's steps](https://developer.android.com/studio/run/emulator-acceleration) for WHPX on Windows, Hypervisor.Framework on macOS or KVM on Linux. Setup does not configure a hypervisor or boot the emulator.

### What setup can download

On a supported computer, setup can add missing `platform-tools` and `emulator` packages. The SDK must be writable and already hold a license record.

It uses the [Google Android CLI](https://developer.android.com/tools/agents/android-cli/commands/sdk_install) from its standard per-user folder, or the [SDK Command-line Tools](https://developer.android.com/tools/sdkmanager) inside the SDK you selected. It does not run whatever `android` program is on your `PATH`.

It never accepts a license for you, runs a bootstrap installer, adds custom repositories, updates packages you have, or asks for administrator rights. Google's package manager has the last word on licenses.

- **A license problem:** review the license in Android Studio's SDK Manager.
- **A Java problem:** point `JAVA_HOME` at a [compatible JDK](https://developer.android.com/build/jdks) for `sdkmanager`.

## iOS on macOS

1. Install the full [Xcode](https://developer.apple.com/xcode/resources/). The standalone Command Line Tools are not enough.
2. Open it once to finish the first launch, and review any license or administrator prompt.
3. Install an iOS runtime from [Xcode's Components settings](https://developer.apple.com/documentation/xcode/downloading-and-installing-additional-xcode-components).

If you have more than one Xcode, choose the full one in Xcode > Settings > Locations, or set `DEVELOPER_DIR`.

Setup checks which Xcode is selected and whether it reports an iOS runtime. It does not sign in, download Xcode or a runtime, or boot a simulator.
