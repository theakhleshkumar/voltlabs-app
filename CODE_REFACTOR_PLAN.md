# VoltLabs — Multi-Device Ecosystem Refactor Plan

> **Status:** Proposal / not yet started
> **Written:** 2026-08-20
> **Target release:** versionCode 10 (current live version is 9 / v1.3)

---

## 1. Why we're doing this

VoltLabs today supports exactly one device: the Smart Lamp. The plan is to grow it into an
ecosystem — smart switches, extension boards, sensors, and whatever comes after.

The problem is that "lamp" is currently hardcoded in a lot of places, not stored as a
proper concept. So adding a second device type today would mean editing screens all over
the app and adding `if (type === 'lamp') ... else ...` branches everywhere. That gets
unmanageable fast — by the third or fourth device it becomes a mess nobody wants to touch.

**The goal of this refactor:** make adding a new device type a matter of creating one new
folder and registering one entry. No hunting through existing screens.

This is the right time to do it: the codebase is still small, and we've just shipped, so
there's a natural gap before the next feature push.

---

## 2. Is this risky? Can the app crash?

Fair question, since the app is live. Honest answer:

### The one real risk: broken import paths

Most of this refactor is **moving files**, not rewriting logic. When a file moves, every
`import` pointing at it must be updated. Miss one, and the app fails to bundle — you'd see
a red screen saying "Unable to resolve module ..." the moment you run it.

That sounds scary but it's actually the *safest* kind of bug:

- It fails **immediately and loudly**, at build/startup — not silently in production
- Metro tells you the exact file and the exact missing path
- It's impossible to miss during testing — the app won't even open

There's no scenario where a missed import quietly ships and crashes users later.

### What is genuinely zero-risk

| Change | Why it's safe |
|---|---|
| Adding `deviceType` to navigation params | Purely additive — nothing reads it yet, existing params untouched |
| Device registry with a `lamp` fallback | `getDeviceConfig(undefined)` returns the lamp config, so old data still works |
| `api.registerDevice()` sending `type` | Backend already has this field with `default: 'lamp'` — it just ignored the client before |
| Deleting lamp screens from `screens/index.js` | Verified: nothing imports them from that barrel (see §6, Phase 2) |

### The most important point

**None of this reaches users until you build and upload a new AAB.**

Version 9 (1.3) stays live and untouched the entire time. You test locally with
`npx react-native run-android`, confirm every flow works, and only then decide to ship.
If something's wrong, you just don't upload.

### Rollback

Do the work on a branch:

```bash
git checkout -b refactor/device-modules
```

If anything goes sideways: `git checkout main` and you're back to the shipped code
instantly. Nothing to undo.

---

## 3. What the code looks like today

### The good news

A lot of the foundation is already device-agnostic and needs **no changes at all**:

- `src/context/AuthContext.js` — auth, nothing device-specific
- `src/context/DeviceStatusContext.js` — MQTT state, keyed by device name, treats payloads as opaque
- `src/utils/mqttClient.js` — topic format `voltlabs/{deviceId}/{secret}/status` is already generic
- `src/services/api.js` — generic REST client (one small addition needed, see §6)
- `src/utils/secureStorage.js`, `deviceManager.js`, `blePermissions.js`, `bluetoothEnable.js`
- Backend `Device.js` — **already has** `type: { enum: ['lamp','switch','sensor','other'], default: 'lamp' }`

That last one is significant: the backend was built for this from day one. It's the client
that never caught up.

### Where "lamp" is hardcoded

| Location | What's hardcoded |
|---|---|
| `src/navigation/DeviceControlTabs.js` | The 5 lamp tabs (Home/Colors/Scenes/Schedule/Settings) — every device gets these |
| `src/screens/HomeScreen.js:115` | `lightbulb-on` / `lightbulb-outline` icon for every device regardless of type |
| `src/screens/BleScanScreen.js` | BLE filter `device.name.startsWith('VoltLabs_Lamp_')` |
| `src/screens/SetupInstructionsScreen.js` | Lamp-specific setup text, ignores `route.params` entirely |
| `src/screens/DeviceStatusScreen.js` | "Turn lamp on" / "Turn lamp off" accessibility labels |
| `src/screens/DeviceSettingsScreen.js` | "This resets the lamp to factory settings..." |
| `src/hooks/useDeviceStatus.js` | Returns `brightness`, `r`, `g`, `b`, `wakeUp`, `schedules`, `sleepTimer` — all lamp state |

### The broken link (worth knowing about)

`SelectDeviceTypeScreen` already tries to pass the device type forward:

```js
// src/screens/SelectDeviceTypeScreen.js:24
navigation.navigate('SetupInstructions', { deviceType: device.name });
```

But there are two problems with it:

1. **It passes the display name**, `'Smart Lamp'` — not a stable key like `'lamp'`. Display
   strings shouldn't be used as lookup keys; renaming the label would silently break routing.

2. **The value dies immediately.** The next four screens forward nothing:

   ```js
   SetupInstructionsScreen.js:32   navigation.navigate('ProvisioningIntro')      // no params
   ProvisioningIntroScreen.js:34   navigation.navigate('PermissionRequest')      // no params
   PermissionRequestScreen.js:43   navigation.navigate('BleScan')                // no params
   BleScanScreen.js:358            navigation.navigate('Provisioning', { deviceId, deviceName })
   ```

   So by the time we reach provisioning and call `api.registerDevice()`, the type is long gone.
   That's why every device in the database is `'lamp'` — it's the backend default, not a
   real choice.

Fixing this chain is most of Phase 3.

---

## 4. Target structure

```
src/
  devices/                         ← NEW
    registry.js                    ← the single place device types are declared
    lamp/                          ← everything lamp-specific, self-contained
      hooks/
        useLampStatus.js           ← moved from src/hooks/useDeviceStatus.js
      navigation/
        LampControlTabs.js         ← moved from src/navigation/DeviceControlTabs.js
      screens/
        DeviceStatusScreen.js      ← moved from src/screens/
        ColorPickerScreen.js       ← moved
        ScenesScreen.js            ← moved
        ScheduleScreen.js          ← moved
        DeviceSettingsScreen.js    ← moved

  screens/                         ← now ONLY generic screens
    SplashScreen.js  WelcomeScreen.js  LoginScreen.js  OtpScreen.js
    HomeScreen.js  AccountScreen.js  AddDeviceScreen.js
    SelectDeviceTypeScreen.js  SetupInstructionsScreen.js
    ProvisioningIntroScreen.js  PermissionRequestScreen.js
    BleScanScreen.js  ProvisioningScreen.js
    index.js

  navigation/
    RootNavigator.js               ← unchanged
    MainTabs.js                    ← unchanged
    TabBarIcon.js                  ← unchanged
    DeviceControlTabs.js           ← becomes a thin router (~15 lines)

  hooks/
    useMqttConnection.js           ← NEW: extracted generic half of the old hook

  context/  services/  utils/  constants/   ← all unchanged
```

The rule: **if it mentions a lamp, it belongs in `src/devices/lamp/`.**

---

## 5. The device registry

This is the centrepiece. `src/devices/registry.js`:

```js
import LampControlTabs from './lamp/navigation/LampControlTabs';

export const DEVICE_REGISTRY = {
  lamp: {
    label: 'Smart Lamp',
    icon: (isActive) => (isActive ? 'lightbulb-on' : 'lightbulb-outline'),
    bleNamePrefix: 'VoltLabs_Lamp_',
    ControlTabs: LampControlTabs,
    setupSteps: [
      'Make sure your lamp is plugged in and powered on.',
      'Press and hold the touch sensor for 5 seconds until it blinks blue.',
    ],
  },

  // Future — this is the entire diff to add a new device:
  // switch: {
  //   label: 'Smart Switch',
  //   icon: (isActive) => (isActive ? 'toggle-switch' : 'toggle-switch-off'),
  //   bleNamePrefix: 'VoltLabs_Switch_',
  //   ControlTabs: SwitchControlTabs,
  //   setupSteps: [...],
  // },
};

// Unknown/missing type falls back to lamp so existing installs never break.
export const getDeviceConfig = (type) => DEVICE_REGISTRY[type] ?? DEVICE_REGISTRY.lamp;
```

The fallback in `getDeviceConfig` is deliberate and load-bearing: if a device somehow has
no `type`, or a type this app version doesn't know about, it renders as a lamp rather than
crashing on `undefined.ControlTabs`.

---

## 6. Execution plan

Five phases, each independently testable. **Run the app after every phase** — that way if
something breaks you know exactly which change caused it, instead of debugging 15 files at once.

### Phase 0 — Firmware: emit a hardware ID (do this first)

Prerequisite for the iOS work in §10, and it slots naturally into Phase 3.

In `c:\dev\SmartLamp\components\ble_provisioning\ble_provisioning.c:256`, the success
payload currently sends only the secret:

```c
snprintf(ok_payload, sizeof(ok_payload), "{\"ok\":1,\"mqttSecret\":\"%s\"}", s_mqtt_secret);
```

Add the full BT MAC as a stable, platform-independent hardware ID:

```c
uint8_t mac[6];
esp_read_mac(mac, ESP_MAC_BT);
snprintf(ok_payload, sizeof(ok_payload),
         "{\"ok\":1,\"mqttSecret\":\"%s\",\"hwId\":\"%02X%02X%02X%02X%02X%02X\"}",
         s_mqtt_secret, mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
```

Check the `ok_payload` buffer is large enough for the extra ~20 characters.

The app treats `hwId` as optional (`status.hwId || connectedDevice.id`), so old lamps
already in the field keep working unchanged.

✅ **Test:** flash a lamp, provision it, confirm the app logs a `hwId` in the BLE response.

---

### Phase 1 — Create the registry (additive, zero risk)

Create `src/devices/registry.js` as shown above, but pointing `ControlTabs` at the *existing*
`src/navigation/DeviceControlTabs.js` for now.

Nothing imports it yet. The app is byte-for-byte unchanged in behaviour.

✅ **Test:** app builds and runs exactly as before.

---

### Phase 2 — Move the lamp files

Move these 7 files into `src/devices/lamp/`:

| From | To |
|---|---|
| `src/screens/DeviceStatusScreen.js` | `src/devices/lamp/screens/DeviceStatusScreen.js` |
| `src/screens/ColorPickerScreen.js` | `src/devices/lamp/screens/ColorPickerScreen.js` |
| `src/screens/ScenesScreen.js` | `src/devices/lamp/screens/ScenesScreen.js` |
| `src/screens/ScheduleScreen.js` | `src/devices/lamp/screens/ScheduleScreen.js` |
| `src/screens/DeviceSettingsScreen.js` | `src/devices/lamp/screens/DeviceSettingsScreen.js` |
| `src/navigation/DeviceControlTabs.js` | `src/devices/lamp/navigation/LampControlTabs.js` |
| `src/hooks/useDeviceStatus.js` | `src/devices/lamp/hooks/useLampStatus.js` |

Then fix imports. The full list of what needs updating — this is *all* of it, verified by
searching the codebase:

**a) `src/hooks/useDeviceStatus.js` splits in two.**
It currently exports two unrelated things. The lamp-specific `useDeviceStatus(deviceName)`
becomes `useLampStatus(deviceName)` in the lamp folder. The generic `useMqttConnection()`
moves to a new `src/hooks/useMqttConnection.js`.

> ⚠️ **Naming trap:** there are two different things called `useDeviceStatus` today —
> the hook in `src/hooks/`, and a *different* context accessor exported from
> `src/context/DeviceStatusContext.js:244`. Several files import both and alias one
> (see `DeviceSettingsScreen.js:16-17`). Only the **hook** is being renamed. The context
> export keeps its name and stays where it is. Don't rename both.

**b) The 5 moved screens** each update their hook import:
```js
// before
import { useDeviceStatus } from '../hooks/useDeviceStatus';
// after
import { useLampStatus } from '../hooks/useLampStatus';
```
…and their `../` paths for shared code become `../../../`:
```js
import { colors, fonts } from '../../../constants/theme';
import api from '../../../services/api';
import { useDeviceStatus } from '../../../context/DeviceStatusContext';
```

**c) `LampControlTabs.js`** updates its five screen imports from `../screens/X` to
`../screens/X` (unchanged, since both moved together) and its hook/theme paths to
`../hooks/useLampStatus` and `../../../constants/theme`.

**d) `src/screens/index.js`** — delete lines 14–18 (the five lamp screen exports).

> ✅ **Verified safe:** nothing imports the lamp screens from this barrel.
> `RootNavigator.js:4-16` imports only the 11 generic screens from it, and
> `DeviceControlTabs.js:12-16` imports the lamp screens by direct path, not via the barrel.
> These five lines are already dead code.

**e) `src/navigation/RootNavigator.js:17`** — update the import path:
```js
import DeviceControlTabs from './DeviceControlTabs';   // stays — see Phase 4
```
(No change yet in this phase; `DeviceControlTabs.js` still exists as the old file until
Phase 4 replaces it. To keep Phase 2 self-contained, temporarily have the old path
re-export the moved file.)

✅ **Test:** full lamp flow — open a device, all 5 tabs, power toggle, colour picker,
scenes, schedule, remove device.

---

### Phase 3 — Thread `deviceType` through the app

This is the behavioural change: making the app actually *know* what kind of device it's
dealing with.

**a) `SelectDeviceTypeScreen.js`** — add a stable `type` key to the list, and pass that
instead of the display name:

```js
const deviceTypes = [
  { id: 1, type: 'lamp',   name: 'Smart Lamp',           icon: '💡', enabled: true },
  { id: 2, type: 'switch', name: 'Smart Extension Board', icon: '🔌', enabled: false, comingSoon: true },
];

const handleDeviceSelect = (device) => {
  if (device.enabled) {
    navigation.navigate('SetupInstructions', { deviceType: device.type });  // was device.name
  }
};
```

**b) Forward the param through the four screens that currently drop it:**

```js
// SetupInstructionsScreen.js:32
const { deviceType } = route.params;
navigation.navigate('ProvisioningIntro', { deviceType });

// ProvisioningIntroScreen.js:34
const { deviceType } = route.params;
navigation.navigate('PermissionRequest', { deviceType });

// PermissionRequestScreen.js:43
const { deviceType } = route.params;
navigation.navigate('BleScan', { deviceType });

// BleScanScreen.js:358
navigation.navigate('Provisioning', {
  deviceId: connectedDevice.id,
  deviceName: connectedDevice.name || 'Unknown Device',
  deviceType,                                              // ← added
});
```

**c) `SetupInstructionsScreen.js`** — render from the registry instead of hardcoded text:
```js
const config = getDeviceConfig(deviceType);
// map over config.setupSteps
```

**d) `BleScanScreen.js`** — filter by the registry prefix:
```js
// before: device.name.startsWith('VoltLabs_Lamp_')
// after:
const config = getDeviceConfig(deviceType);
device.name.startsWith(config.bleNamePrefix)
```

**e) `src/services/api.js`** — accept and send the type:
```js
registerDevice(deviceId, name, wifiInfo, mqttSecret, deviceType = 'lamp') {
  return this.request('/devices', {
    method: 'POST',
    body: { deviceId, name, wifi: wifiInfo, mqttSecret, type: deviceType },
  });
}
```
The `= 'lamp'` default means any caller that doesn't pass a type behaves exactly as today.

**f) `ProvisioningScreen.js`** — capture and pass it. The screen already snapshots values
into `currentDeviceId` / `currentDeviceName` before the async callback; add
`currentDeviceType` alongside them and pass it as the 5th argument to `registerDevice`.

> Note there are **two** success paths in this file that call `registerDevice` — the
> current compact-format handler (~line 174) and the legacy-format handler (~line 244).
> Update both, or the legacy path will silently keep registering devices without a type.

**f2) `ProvisioningScreen.js` — also switch `deviceId` to the hardware ID.**

See §10.3 for the full reasoning. In short: `deviceId` currently comes from
`connectedDevice.id`, which is a MAC address on Android but a per-phone UUID on iOS. Once
the firmware sends its hardware ID (Phase 0), use that instead:

```js
const currentDeviceId = status.hwId || connectedDevice.id;  // fall back for old firmware
```

Do this now rather than later — Phase 3 is already rewriting this exact call, and changing
the primary key after iOS ships means a data migration.

**g) `HomeScreen.js`** — use the registry for the icon, and pass the type onward:
```js
const config = getDeviceConfig(item.type);
// icon: config.icon(isLit)   instead of hardcoded 'lightbulb-on'/'lightbulb-outline'

navigation.navigate('DeviceControl', {
  deviceId: item.deviceId,
  deviceName: item.name,
  deviceType: item.type,      // ← added
});
```

✅ **Test:** add a brand-new device end-to-end. Then check MongoDB — the new device
document should have `type: 'lamp'` because we *sent* it, not because of the default.
Existing devices are unaffected (they already have `type: 'lamp'` from the default).

---

### Phase 4 — Make `DeviceControlTabs` dynamic

Replace `src/navigation/DeviceControlTabs.js` entirely. It stops being a lamp tab bar and
becomes a router:

```js
import React from 'react';
import { getDeviceConfig } from '../devices/registry';

const DeviceControlTabs = ({ route }) => {
  const { deviceName, deviceId, deviceType } = route.params || {};
  const { ControlTabs } = getDeviceConfig(deviceType);
  return <ControlTabs deviceName={deviceName} deviceId={deviceId} deviceType={deviceType} />;
};

export default DeviceControlTabs;
```

`LampControlTabs` changes signature — it now takes props directly instead of reading
`route.params`:

```js
const LampControlTabs = ({ deviceName, deviceId, deviceType }) => {
  const { isOnline, power } = useLampStatus(deviceName);
  // ...rest is unchanged: same 5 tabs, same enable/disable logic
```

Also add `deviceType` to the `initialParams` of the two tabs that need it for their
display strings:
```js
initialParams={{ deviceName, deviceId, deviceType }}   // HomeTab and SettingsTab
```

✅ **Test:** open a device from Home — all five tabs render, tab disabling still works
when the lamp is off/offline.

---

### Phase 5 — Remove hardcoded lamp wording

Now that `deviceType` reaches the screens, replace the lamp-specific copy:

**`DeviceStatusScreen.js`** — `"Turn lamp on"` → `` `Turn ${config.label} on` ``
(also "Lamp is ON" and the accessibility labels).

**`DeviceSettingsScreen.js`** — the two dialog strings:
```js
`This will erase your ${config.label}'s Wi-Fi settings, reset it to factory
 defaults, and permanently remove it from your account. This cannot be undone.`

`Your ${config.label} appears to be offline, so it can't be reset remotely right now...`
```

✅ **Test:** the wording reads correctly ("Smart Lamp", not "lamp"). Adjust the label in
the registry if the phrasing reads awkwardly — that's now a one-line change in one file.

---

## 7. Full list of touched files

**New (8):**
```
src/devices/registry.js
src/devices/lamp/navigation/LampControlTabs.js
src/devices/lamp/hooks/useLampStatus.js
src/devices/lamp/screens/DeviceStatusScreen.js
src/devices/lamp/screens/ColorPickerScreen.js
src/devices/lamp/screens/ScenesScreen.js
src/devices/lamp/screens/ScheduleScreen.js
src/devices/lamp/screens/DeviceSettingsScreen.js
src/hooks/useMqttConnection.js
```

**Deleted (7)** — the originals of the moved files, plus the old hook.

**Modified (9):**
```
src/navigation/DeviceControlTabs.js      rewritten as a ~15-line router
src/screens/index.js                     drop 5 dead exports
src/screens/HomeScreen.js                registry icon + pass deviceType
src/screens/SelectDeviceTypeScreen.js    stable type key
src/screens/SetupInstructionsScreen.js   registry setupSteps + forward param
src/screens/ProvisioningIntroScreen.js   forward param
src/screens/PermissionRequestScreen.js   forward param
src/screens/BleScanScreen.js             registry bleNamePrefix + forward param
src/screens/ProvisioningScreen.js        pass type to registerDevice (both paths)
src/services/api.js                      registerDevice accepts type
```

**Firmware (Phase 0, separate repo):**
```
c:\dev\SmartLamp\components\ble_provisioning\ble_provisioning.c
  line ~256  add hwId to the provisioning OK payload
  line ~445  widen the device-name MAC suffix (see §10.3)
```

**iOS (Phase 6, after v1.4 ships):**
```
ios/VoltLabsApp/Info.plist        Bluetooth usage string, Inter fonts, display name
ios/VoltLabsApp/*.ttf             the four Inter files, added to the Xcode project
src/screens/PermissionRequestScreen.js   Platform.select copy + hide the enable button
src/screens/BleScanScreen.js      wait for BleManager state PoweredOn before scanning
(17 screens)                      safe-area audit
```

**Unchanged:** all of `context/`, `utils/`, `constants/`, `components/`,
`navigation/RootNavigator.js`, `navigation/MainTabs.js`, `navigation/TabBarIcon.js`,
and **the entire backend**.

---

## 8. After this: adding a new device type

This is the payoff. To add, say, a Smart Switch:

1. **Create** `src/devices/switch/` with `screens/`, `hooks/`, `navigation/`
2. **Build** `SwitchControlTabs.js` and whatever control screens that device needs
   (a switch probably wants far fewer than five tabs)
3. **Register** one entry in `src/devices/registry.js`
4. **Enable** it in `SelectDeviceTypeScreen`'s list (`enabled: true`, drop `comingSoon`)
5. **Add** `'switch'` to the backend `Device.type` enum — *already there*, actually

Everything else — provisioning flow, BLE scanning, Home screen icon, tab routing, setup
instructions — picks it up with no further edits.

---

## 9. Verification checklist

Run through this after Phase 5, before building a release:

- [ ] `npx react-native run-android` builds with no "unable to resolve module" errors
- [ ] Login → Home renders the existing lamp with the correct icon
- [ ] Tapping the lamp opens Device Control; all 5 tabs present and working
- [ ] Power toggle works; Colours/Scenes disable correctly when the lamp is off
- [ ] Schedule tab stays enabled while the lamp is off but online
- [ ] Add Device → Smart Lamp → setup steps render from the registry
- [ ] BLE scan still finds `VoltLabs_Lamp_*` devices
- [ ] Full provisioning succeeds; new device appears on Home
- [ ] New device in MongoDB has `type: 'lamp'` (check it's sent, not defaulted — temporarily
      pass a different value to confirm the field is really coming from the client)
- [ ] Remove Device works end-to-end (lamp factory-resets, disappears from Home)
- [ ] Delete Account still works
- [ ] Kill and relaunch the app — MQTT reconnects, status is live

---

## 10. iOS compatibility

The `ios/` folder already exists (RN 0.83 scaffolded it), but the app has never been built
for it. Here's what's actually in the way, found by reading the code rather than guessing.

### 10.1 Two hard blockers — the app will not run on iOS today

**a) Missing Bluetooth usage string → guaranteed crash.**
`ios/VoltLabsApp/Info.plist` has no `NSBluetoothAlwaysUsageDescription`. iOS terminates the
app the instant `new BleManager()` initialises without it. Not a warning — an immediate
kill, before any UI appears. Add:

```xml
<key>NSBluetoothAlwaysUsageDescription</key>
<string>VoltLabs uses Bluetooth to set up your smart devices and connect them to Wi-Fi.</string>
```

Also note `NSLocationWhenInUseUsageDescription` is currently present but **empty** — Apple
rejects empty usage strings at review. Either fill it in or remove the key (BLE on iOS
doesn't need location, unlike Android ≤11).

**b) Inter fonts aren't registered → the whole app renders in the wrong typeface.**
The four `.ttf` files live only in `android/app/src/main/assets/fonts/`. `UIAppFonts` in
Info.plist lists just `MaterialCommunityIcons.ttf`. Every `fontFamily: 'Inter-Regular'` in
`theme.js` would silently fall back to San Francisco — no error, just an app that doesn't
look like VoltLabs. Copy the four files into the Xcode project and register them:

```xml
<key>UIAppFonts</key>
<array>
  <string>MaterialCommunityIcons.ttf</string>
  <string>Inter-Regular.ttf</string>
  <string>Inter-Medium.ttf</string>
  <string>Inter-SemiBold.ttf</string>
  <string>Inter-Bold.ttf</string>
</array>
```

### 10.2 One structural problem: device identity is platform-dependent

This is the important one, and the reason iOS is worth thinking about *before* the refactor
rather than after.

`BleScanScreen.js:359` registers the device using the BLE peripheral identifier:

```js
navigation.navigate('Provisioning', {
  deviceId: connectedDevice.id,   // ← platform-dependent
  ...
});
```

| Platform | What `connectedDevice.id` actually is |
|---|---|
| Android | The device's **BT MAC address** — stable, global, identical on every phone |
| iOS | A **CoreBluetooth UUID generated per phone** — different on every device, and it can change |

CoreBluetooth deliberately hides MAC addresses, so this isn't a library quirk to work
around; it's how iOS works by design.

`deviceId` is the `unique: true` primary key on the backend `Device` model. So the same
physical lamp provisioned from an iPhone gets a *different* database record than from an
Android phone, and Mongo's unique constraint can't catch it because the values genuinely
differ. Two users, or one user with two phones, would end up with duplicate devices.

**The good news:** MQTT is unaffected. Topics are keyed on the device *name*
(`VoltLabs_Lamp_XXXX`), which the firmware derives from its own MAC — so messaging is
already platform-independent. It's only the database key that breaks.

**The fix** is Phase 0 + Phase 3(f2): have the firmware send its hardware ID during
provisioning, and use that as `deviceId`. Roughly two lines of change across both repos,
done while we're already rewriting that code path. Left until after iOS ships, it becomes a
migration of live production data.

### 10.3 A scaling bug found along the way (worth fixing now)

Not iOS-specific, but it surfaced while tracing device identity, and it matters much more
for an ecosystem than for a single product.

`ble_provisioning.c:445` builds the device name from only the **last two bytes** of the MAC:

```c
snprintf(device_name, sizeof(device_name), "VoltLabs_Lamp_%02X%02X", mac[4], mac[5]);
```

That's 65,536 possible names. By the birthday paradox there's a ~50% chance of a collision
once about **300 lamps** are in the field — and far sooner than you'd intuitively expect.

Because the MQTT topic is keyed on the name, a collision means two customers' lamps sharing
a topic: each would see and control the other's device. That's the same class of
cross-tenant issue the security pass closed last time.

Fix by widening the suffix while you're in this file for Phase 0:

```c
"VoltLabs_%s_%02X%02X%02X", kind, mac[3], mac[4], mac[5]    // 16.7M values
```

Existing lamps keep their current names and keep working — the app matches on the
`VoltLabs_Lamp_` prefix, and the backend keys on whatever name was registered.

### 10.4 Behavioural differences (no crash, but wrong UX)

| Area | Android today | iOS reality |
|---|---|---|
| Turning Bluetooth on | `BluetoothModule.requestEnable()` shows a system dialog | **Impossible.** iOS never lets an app enable Bluetooth — you can only tell the user to do it in Control Center |
| Permission timing | Dedicated `PermissionRequestScreen` before scanning | Prompt appears automatically at first scan; a pre-screen is redundant |
| BLE readiness | Scan works more or less immediately | Must wait for `BleManager` state `PoweredOn` via `onStateChange` before scanning, or the scan silently returns nothing |
| Background MQTT | Fairly tolerant | Aggressively suspends the JS thread |

`bluetoothEnable.js` and `blePermissions.js` are both already correctly guarded with
`Platform.OS !== 'android'` and return safe values — so **nothing crashes**. But
`PermissionRequestScreen`'s UX assumes it can do something it can't on iOS, and it should
`Platform.select` its copy and its "enable Bluetooth" button.

On background MQTT, the existing `AppState` foreground-reconnect logic in
`DeviceStatusContext.js` (the `FORCE_RECONNECT_THRESHOLD_MS` path) was written for Android's
socket-killing behaviour and will do exactly the right thing on iOS too. That one's already
handled.

### 10.5 Trusted-device login — not a problem after all

An earlier draft of this plan claimed trusted-device login would break on iOS after a
reinstall, because `DeviceInfo.getUniqueId()` returns `identifierForVendor`, which changes
when the app is deleted and reinstalled. **That was wrong**, and reading
`deviceManager.js` properly shows why.

`getOrCreateDeviceId()` calls `getUniqueId()` only once, on first run, then persists the
result to secure storage and returns the stored value on every later call. Because the
keychain entry survives a reinstall, so does the device ID — it never gets regenerated,
so it can never drift away from the stored trusted-device token. No change needed.

There is a genuine platform difference here, but it is not a defect: iOS keychain items
persist after the app is deleted, whereas the Android Keystore backing is cleared on
uninstall. So on iOS a delete-and-reinstall silently signs the user back in, while on
Android it asks for an OTP. Worth knowing when testing, and worth a deliberate decision
later if that asymmetry ever matters.

### 10.6 Smaller items

- **Safe areas** — only `HomeScreen` uses `SafeAreaView`; the other 17 screens don't. On
  notched iPhones they'll collide with the status bar and home indicator. `react-native-safe-area-context` is already installed, so this is an audit, not an integration.
- **`CFBundleDisplayName`** is `VoltLabsApp`; should be `VoltLabs` to match the Play listing.
- **Local dev backend** over plain HTTP — `NSAllowsLocalNetworking` is already `true`, but
  iOS 14+ also wants `NSLocalNetworkUsageDescription` for LAN access.
- **CocoaPods** — `cd ios && pod install` needed before the first build.
- **Account deletion** — App Store Guideline 5.1.1(v) requires it, same as Play. Already built. ✅
- **You need a Mac.** iOS builds cannot be produced on Windows. Xcode on macOS, or a cloud
  Mac service (MacStadium, Codemagic, EAS Build).

### 10.7 How this changes the refactor

Mostly it *validates* it — but two adjustments:

1. **Phase 0 and Phase 3(f2) are new**, covering the hardware-ID fix. Cheap now, a
   production data migration later.
2. **Setup steps become platform-aware.** This is a natural fit for the registry, which
   already owns per-device copy:

   ```js
   setupSteps: Platform.select({
     android: ['Plug in your lamp.', 'Hold the touch sensor 5s until it blinks blue.'],
     ios:     ['Plug in your lamp.', 'Turn on Bluetooth in Control Center.',
               'Hold the touch sensor 5s until it blinks blue.'],
   }),
   ```

The modular structure genuinely helps here: platform differences concentrate in the
provisioning flow and the registry, rather than being scattered through per-device screens.

### 10.8 Suggested iOS sequencing

Treat iOS as **Phase 6**, after the refactor is merged and v1.4 has shipped on Android:

1. Info.plist — Bluetooth usage string, Inter fonts, display name, empty-location cleanup
2. `pod install`, get a debug build onto a real iPhone (BLE does not work in the Simulator)
3. Safe-area audit across the 17 screens
4. `Platform.select` the provisioning copy and permission screen
5. Wait-for-`PoweredOn` before scanning
6. Trusted-device ID/keychain mismatch handling
7. Full end-to-end test on device: provision → control → schedule → remove → delete account

---

## 11. Open decision — should `SmartLamp` move into this repo?

Not part of the refactor above; a separate call to make.

Right now the code is split across two locations:

```
c:\dev\VoltLabsApp\        app + backend/ (already together)
c:\dev\SmartLamp\          ESP32 firmware (separate)
```

The backend already lives inside the app repo, so this is half a monorepo already. The
natural completion would be:

```
c:\dev\VoltLabs\
  src/            React Native app
  android/
  backend/
  firmware/
    lamp/         ← from c:\dev\SmartLamp\
    switch/       ← future
```

**Arguments for:** changes that span firmware and app (the MQTT topic restructure, the
factory-reset command, the account-deletion wipe — all three of our recent efforts) become
one commit in one repo instead of two commits that can drift out of sync. And as devices
multiply, having `firmware/lamp/`, `firmware/switch/` side by side mirrors the
`src/devices/lamp/`, `src/devices/switch/` structure nicely.

**Arguments against / things to handle:** PlatformIO has its own `.git`, its own
`.pio/` build cache (large — must be gitignored), and its own toolchain. Merging git
histories takes a bit of care if you want to preserve them. And it makes the repo
noticeably bigger to clone.

**Suggestion:** do the app-side refactor first (§6), confirm it's solid, ship versionCode
10, *then* decide on the monorepo separately. No reason to combine two disruptive changes
into one risky step.

---

## 12. Suggested sequencing

1. Branch: `git checkout -b refactor/device-modules`
2. **Phase 0** — firmware hardware ID (+ the wider name suffix from §10.3)
3. Phases 1 → 5, testing after each
4. Full verification checklist (§9)
5. Merge to `main`
6. Bump to versionCode 10 / versionName 1.4, build AAB, upload
7. **Phase 6** — iOS parity pass (§10.8), once a Mac is available
8. Separately: decide on the monorepo question (§11)

There's no deadline pressure here — the live app is stable. This is groundwork, best done
carefully.

The one item that is genuinely time-sensitive is the hardware-ID fix in Phase 0 / 3(f2):
every device provisioned before that lands is another row keyed on a platform-dependent ID
that a future migration will have to reconcile.
