# iOS — Mac session checklist

Everything that could be done on Windows is already done and committed on the
`refactor/device-modules` branch. This file is the part that needs a Mac.

Written for borrowed Mac access, so it is ordered to get the most value from the
shortest session.

---

## Before you sit down at the Mac

Check these, because two of them are large downloads and change how long this takes.

| Check | How | If missing |
|---|---|---|
| Xcode installed | Open Spotlight, type "Xcode" | ~10 GB from the App Store. If it's not there, this is a much bigger ask — consider finding a Mac that has it |
| Node installed | `node --version` in Terminal | `brew install node`, or download from nodejs.org |
| CocoaPods installed | `pod --version` | `sudo gem install cocoapods` |
| Xcode command line tools | `xcode-select -p` | `xcode-select --install` |

Also: **the branch must be pushed** so the Mac can pull it. Ask me to commit and
push `refactor/device-modules` before your session, or it won't be there.

---

## Stage 1 — Simulator (no iPhone, no Apple ID, no signing)

Do this first. It verifies the build, the fonts, and every screen's layout, and it
needs none of the signing setup that eats time. BLE won't work in the Simulator, but
everything else will.

```bash
git clone <your repo url> voltlabs
cd voltlabs
git checkout refactor/device-modules
npm install

# Fonts are already linked into the Xcode project - no step needed here.
cd ios && pod install && cd ..

npx react-native run-ios
```

### What "working" looks like

- [ ] App launches without an immediate crash
      *(if it dies instantly on the BLE screen, the Info.plist Bluetooth key didn't take)*
- [ ] Text is **Inter**, not the default San Francisco — check the Welcome screen
      heading. If it looks like stock iOS system font, the font linking didn't take
- [ ] Home screen name under the app icon reads **VoltLabs**, not VoltLabsApp
- [ ] Login screen accepts a phone number and the OTP arrives

> **Backend note:** debug builds use the LAN dev URL in `src/services/api.js`, which
> points at the Windows machine and won't be reachable from the Mac. Before running,
> temporarily change the `__DEV__` branch of `baseUrl` to the production URL:
> `https://voltlabs-app.onrender.com/api`. Don't commit that change.

### Screenshots I need

Safe-area problems (content under the notch or the home indicator) are trivial to fix
once seen and risky to fix blind, so I deliberately left them. Please grab these:

- [ ] Welcome screen — top of the screen, under the notch
- [ ] Login screen — the button at the bottom, near the home indicator
- [ ] Home tab — top and the tab bar at the bottom
- [ ] Setup instructions screen — bottom button
- [ ] Account tab

Simulator screenshot: `Cmd + S`, or File → Save Screen.

---

## Stage 2 — Real iPhone (only if Stage 1 passes)

BLE does not work in the Simulator, so provisioning and lamp control need real hardware.
This is where signing comes in.

1. Plug an iPhone into the Mac, trust the computer
2. Open `ios/VoltLabsApp.xcworkspace` in Xcode — **the `.xcworkspace`, not `.xcodeproj`**
3. Select the project → Signing & Capabilities → tick "Automatically manage signing"
4. Team → add your Apple ID if it isn't listed (a free account works; certificates
   last 7 days, which is fine for testing)
5. If the bundle identifier is taken, change it to something unique like
   `com.codemagnet.voltlabs.test` — **for testing only, don't commit it**
6. Pick your iPhone as the run target, press ▶

### What to test

- [ ] Bluetooth OFF: the screen should say "Turn on Bluetooth in Control Centre" with
      **no ENABLE button**. An ENABLE button here, or an error about "rebuild app
      required", means the iOS branch didn't take
- [ ] Permissions screen lists **only Bluetooth** — no "Nearby devices", no "Location"
- [ ] iOS shows its own Bluetooth permission prompt at first scan
- [ ] Scan finds the lamp
- [ ] Full provisioning: Wi-Fi credentials → lamp connects → device appears on Home
- [ ] Open the lamp: all five tabs, power toggle, colour, scenes, schedule
- [ ] Remove Device

---

## Known-good vs unknown

Already verified from Windows:

- The JS bundles cleanly for iOS (`react-native bundle --platform ios`)
- `NSBluetoothAlwaysUsageDescription` is set — the crash-on-launch blocker is closed
- The empty `NSLocationWhenInUseUsageDescription` that Apple rejects at review is gone
- Icon fonts need no work: `react-native-vector-icons` ships them via its podspec
- **The Inter fonts are already linked into the Xcode project.** `react-native-asset`
  turned out to run fine on Windows (it only rewrites `project.pbxproj` and
  `Info.plist`, both plain text), so this is done. The build-file entries, file
  references, Resources group and — the part that actually matters — the
  `PBXResourcesBuildPhase` entries are all in place, and the project file still
  parses. Xcode has not opened it yet, so it is verified but not proven

Genuinely unknown until someone runs it:

- Whether `pod install` resolves cleanly on that Mac's toolchain
- Whether Xcode accepts the font linking done from Windows
- Every layout and safe-area question
- All BLE behaviour

---

## If something breaks

Send me the error text and I'll work from that. The most likely failures, in order:

1. **`pod install` fails** — usually a CocoaPods version or Ruby issue on that Mac
2. **Fonts still look wrong** — Xcode didn't accept the linking done from Windows.
   Fallback is dragging the four files from `assets/fonts/` into Xcode manually,
   ticking "Copy items if needed" and the VoltLabsApp target
3. **Signing errors on Stage 2** — nearly always the bundle identifier already being
   registered to another Apple ID
