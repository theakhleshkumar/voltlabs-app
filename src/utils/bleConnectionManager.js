/**
 * BLE Connection Manager
 * Stores BleManager instance and connected device to avoid
 * passing non-serializable objects through navigation params
 */

let bleManagerInstance = null;
let connectedDevice = null;

export const BleConnectionManager = {
  /**
   * Set the BleManager instance
   */
  setBleManager(manager) {
    bleManagerInstance = manager;
  },

  /**
   * Get the BleManager instance
   */
  getBleManager() {
    return bleManagerInstance;
  },

  /**
   * Store connected device
   */
  setConnectedDevice(device) {
    connectedDevice = device;
  },

  /**
   * Get connected device
   */
  getConnectedDevice() {
    return connectedDevice;
  },

  /**
   * Clear stored device reference without disconnecting.
   * Call disconnectConnectedDevice() first if the connection is still open.
   */
  clearConnectedDevice() {
    connectedDevice = null;
  },

  /**
   * Cancel the BLE connection and clear the reference.
   * Only call this AFTER removing any active characteristic subscriptions,
   * otherwise the subscription error callback fires with a null code and crashes.
   */
  disconnectConnectedDevice() {
    if (connectedDevice) {
      try {
        connectedDevice.cancelConnection();
      } catch (e) {
        // Ignore — device may already be disconnected
      }
      connectedDevice = null;
    }
  },

  /**
   * Clear all (call on cleanup)
   */
  clearAll() {
    bleManagerInstance = null;
    connectedDevice = null;
  },
};
