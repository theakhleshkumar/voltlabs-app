/**
 * useMqttConnection hook
 * Global MQTT broker connection state, independent of any one device.
 * Device-specific state lives in that device's own hook, e.g.
 * src/devices/lamp/hooks/useLampStatus.js
 */

import { useDeviceStatus as useDeviceStatusContext } from '../context/DeviceStatusContext';

/**
 * @returns {{ isConnected: boolean }}
 */
export function useMqttConnection() {
  const { mqttConnected } = useDeviceStatusContext();
  return { isConnected: mqttConnected };
}

export default useMqttConnection;
