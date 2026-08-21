/**
 * Device registry
 *
 * One entry per supported device type. Everything that varies between device
 * types - control screens, BLE naming, setup copy, list icon - is declared
 * here, so adding a device means adding a folder under src/devices/ and one
 * entry below, rather than editing screens across the app.
 *
 * The `type` keys must match the `type` enum on the backend Device model.
 */

import { Platform } from 'react-native';
import LampControlTabs from './lamp/navigation/LampControlTabs';

export const DEVICE_REGISTRY = {
  lamp: {
    label: 'Smart Lamp',
    shortLabel: 'lamp',

    // Icon for the Home list. `isActive` is true when the device is online AND on.
    icon: (isActive) => (isActive ? 'lightbulb-on' : 'lightbulb-outline'),

    // BLE advertising name prefix used to filter the scan results.
    bleNamePrefix: 'VoltLabs_Lamp_',

    // Bottom-tab navigator shown once a device of this type is opened.
    ControlTabs: LampControlTabs,

    // Shown on the setup-instructions screen.
    emoji: '💡',

    // iOS cannot enable Bluetooth on the user's behalf, so it gets an extra step.
    setupSteps: Platform.select({
      ios: [
        'Plug in your Smart Lamp.',
        'Make sure the light is powered ON.',
        'Turn on Bluetooth in Control Centre.',
        'Keep your phone nearby.',
      ],
      default: [
        'Plug in your Smart Lamp.',
        'Make sure the light is powered ON.',
        'Keep your phone nearby.',
      ],
    }),
  },

  // To add a device type, create src/devices/<type>/ and add an entry here:
  //
  // switch: {
  //   label: 'Smart Switch',
  //   shortLabel: 'switch',
  //   icon: (isActive) => (isActive ? 'toggle-switch' : 'toggle-switch-off'),
  //   bleNamePrefix: 'VoltLabs_Switch_',
  //   ControlTabs: SwitchControlTabs,
  //   setupSteps: [...],
  // },
};

/**
 * Look up a device type's config.
 *
 * Falls back to the lamp config when the type is missing or unrecognised -
 * devices registered before `type` was sent, and device types added in a
 * later app version, both land here rather than crashing on undefined.
 */
export const getDeviceConfig = (type) => DEVICE_REGISTRY[type] || DEVICE_REGISTRY.lamp;

export default DEVICE_REGISTRY;
