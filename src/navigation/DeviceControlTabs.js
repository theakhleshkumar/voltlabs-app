/**
 * DeviceControlTabs
 *
 * Routes an opened device to its device module's tab navigator. The tab set
 * itself is declared per device type in src/devices/registry.js, so adding a
 * device type needs no change here.
 */

import React from 'react';
import { getDeviceConfig } from '../devices/registry';

const DeviceControlTabs = ({ route }) => {
  const { deviceName, deviceId, deviceType } = route.params || {};
  const { ControlTabs } = getDeviceConfig(deviceType);

  return (
    <ControlTabs
      deviceName={deviceName}
      deviceId={deviceId}
      deviceType={deviceType}
    />
  );
};

export default DeviceControlTabs;
