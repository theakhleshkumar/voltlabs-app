import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert, Platform } from 'react-native';
import { requestBlePermissions } from '../utils/blePermissions';
import { fonts } from '../constants/theme';
import { getDeviceConfig } from '../devices/registry';

const PermissionRequestScreen = ({ route, navigation }) => {
  const { deviceType } = route.params || {};
  const config = getDeviceConfig(deviceType);
  const [isRequesting, setIsRequesting] = useState(false);
  const [permissionBlocked, setPermissionBlocked] = useState(false);


  // iOS covers BLE scanning with a single Bluetooth permission; the extra
  // Nearby-devices and Location entries are Android requirements only.
  const permissions = [
    {
      icon: '📶',
      title: 'Bluetooth',
      description: `to find and connect to your ${config.label}`,
    },
    ...(Platform.OS === 'ios'
      ? []
      : [
          {
            icon: '📍',
            title: 'Nearby devices',
            description: `to find your ${config.label}`,
          },
          {
            icon: '🗺️',
            title: 'Location',
            description: 'required by Android for Bluetooth scanning',
          },
        ]),
  ];

 const handleAllowPermissions = async () => {
  // If already blocked, do nothing (prevent loop)
  if (permissionBlocked) {
    Alert.alert(
      'Permission Required',
      'Bluetooth permission is disabled. Please enable it from app settings to continue.',
      [{ text: 'OK' }]
    );
    return;
  }

  const result = await requestBlePermissions();

  if (result === 'granted') {
    navigation.navigate('BleScan', { deviceType });
    return;
  }

  // Permission is blocked
  setPermissionBlocked(true);

  Alert.alert(
    'Permission Required',
    'Bluetooth permission is required to connect to your device.',
    [{ text: 'OK' }]
  );
};



  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Permissions needed for setup</Text>
        <Text style={styles.description}>
          {`To find and connect to your ${config.label}, we need a few permissions.`}
        </Text>

        <View style={styles.permissionsList}>
          {permissions.map((permission, index) => (
            <View key={index} style={styles.permissionItem}>
              <Text style={styles.permissionIcon}>{permission.icon}</Text>
              <View style={styles.permissionInfo}>
                <Text style={styles.permissionTitle}>{permission.title}</Text>
                <Text style={styles.permissionDescription}>
                  {permission.description}
                </Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.reassuranceContainer}>
          <Text style={styles.reassuranceText}>
            We only use these permissions during device setup.
          </Text>
        </View>
      </View>

      <TouchableOpacity
        style={[
          styles.button,
          isRequesting && styles.buttonDisabled,
          permissionBlocked && { opacity: 0.5 },
        ]}
        onPress={handleAllowPermissions}
        disabled={isRequesting}>
        <Text style={styles.buttonText}>
          {isRequesting ? 'Requesting...' : 'Allow permissions'}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    padding: 20,
  },
  content: {
    flex: 1,
    paddingTop: 40,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 24,
    marginBottom: 12,
  },
  description: {
    fontFamily: fonts.regular,
    fontSize: 16,
    color: '#666',
    lineHeight: 24,
    marginBottom: 40,
  },
  permissionsList: {
    marginBottom: 32,
  },
  permissionItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 24,
    paddingHorizontal: 8,
  },
  permissionIcon: {
    fontSize: 32,
    marginRight: 16,
  },
  permissionInfo: {
    flex: 1,
  },
  permissionTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 18,
    marginBottom: 4,
    color: '#000',
  },
  permissionDescription: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
  },
  reassuranceContainer: {
    backgroundColor: '#f5f5f5',
    padding: 16,
    borderRadius: 8,
  },
  reassuranceText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    lineHeight: 20,
  },
  button: {
    backgroundColor: '#000',
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 20,
  },
  buttonDisabled: {
    backgroundColor: '#666',
  },
  buttonText: {
    fontFamily: fonts.semiBold,
    color: '#fff',
    fontSize: 16,
  },
});

export default PermissionRequestScreen;
