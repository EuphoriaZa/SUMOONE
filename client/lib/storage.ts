import AsyncStorage from "@react-native-async-storage/async-storage";

export interface ScanEntry {
  id: string;
  value: string;
  type: "rfid" | "barcode" | "manual";
  timestamp: number;
}

export interface UniqueTag {
  id: string;
  epc: string;
  firstScanned: number;
  lastScanned: number;
  scanCount: number;
}

export interface ConnectedDevice {
  id: string;
  name: string;
  type: "rfid_reader" | "barcode_scanner";
  batteryPercentage: number;
  isConnected: boolean;
  lastSeen: number;
}

const HISTORY_KEY = "@scanner_history";
const UNIQUE_TAGS_KEY = "@unique_tags";
const CONNECTED_DEVICES_KEY = "@connected_devices";

export async function getHistory(): Promise<ScanEntry[]> {
  try {
    const data = await AsyncStorage.getItem(HISTORY_KEY);
    if (data) {
      return JSON.parse(data);
    }
    return [];
  } catch (error) {
    console.error("Error loading history:", error);
    return [];
  }
}

export async function addToHistory(entry: Omit<ScanEntry, "id">): Promise<ScanEntry> {
  try {
    const history = await getHistory();
    const newEntry: ScanEntry = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    };
    const updatedHistory = [newEntry, ...history];
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(updatedHistory));
    return newEntry;
  } catch (error) {
    console.error("Error saving to history:", error);
    throw error;
  }
}

export async function clearHistory(): Promise<void> {
  try {
    await AsyncStorage.removeItem(HISTORY_KEY);
  } catch (error) {
    console.error("Error clearing history:", error);
    throw error;
  }
}

export async function getUniqueTags(): Promise<UniqueTag[]> {
  try {
    const data = await AsyncStorage.getItem(UNIQUE_TAGS_KEY);
    if (data) {
      return JSON.parse(data);
    }
    return [];
  } catch (error) {
    console.error("Error loading unique tags:", error);
    return [];
  }
}

export async function addUniqueTag(epc: string): Promise<{ tag: UniqueTag; isNew: boolean }> {
  try {
    const tags = await getUniqueTags();
    const existingIndex = tags.findIndex((t) => t.epc === epc);

    if (existingIndex >= 0) {
      tags[existingIndex].lastScanned = Date.now();
      tags[existingIndex].scanCount += 1;
      await AsyncStorage.setItem(UNIQUE_TAGS_KEY, JSON.stringify(tags));
      return { tag: tags[existingIndex], isNew: false };
    }

    const newTag: UniqueTag = {
      id: generateId(),
      epc,
      firstScanned: Date.now(),
      lastScanned: Date.now(),
      scanCount: 1,
    };

    const updatedTags = [newTag, ...tags];
    await AsyncStorage.setItem(UNIQUE_TAGS_KEY, JSON.stringify(updatedTags));
    return { tag: newTag, isNew: true };
  } catch (error) {
    console.error("Error adding unique tag:", error);
    throw error;
  }
}

export async function removeUniqueTag(tagId: string): Promise<void> {
  try {
    const tags = await getUniqueTags();
    const updatedTags = tags.filter((t) => t.id !== tagId);
    await AsyncStorage.setItem(UNIQUE_TAGS_KEY, JSON.stringify(updatedTags));
  } catch (error) {
    console.error("Error removing unique tag:", error);
    throw error;
  }
}

export async function clearUniqueTags(): Promise<void> {
  try {
    await AsyncStorage.removeItem(UNIQUE_TAGS_KEY);
  } catch (error) {
    console.error("Error clearing unique tags:", error);
    throw error;
  }
}

export async function getConnectedDevices(): Promise<ConnectedDevice[]> {
  try {
    const data = await AsyncStorage.getItem(CONNECTED_DEVICES_KEY);
    if (data) {
      return JSON.parse(data);
    }
    return [];
  } catch (error) {
    console.error("Error loading connected devices:", error);
    return [];
  }
}

export async function updateConnectedDevice(device: ConnectedDevice): Promise<void> {
  try {
    const devices = await getConnectedDevices();
    const existingIndex = devices.findIndex((d) => d.id === device.id);

    if (existingIndex >= 0) {
      devices[existingIndex] = device;
    } else {
      devices.push(device);
    }

    await AsyncStorage.setItem(CONNECTED_DEVICES_KEY, JSON.stringify(devices));
  } catch (error) {
    console.error("Error updating connected device:", error);
    throw error;
  }
}

export async function removeConnectedDevice(deviceId: string): Promise<void> {
  try {
    const devices = await getConnectedDevices();
    const updatedDevices = devices.filter((d) => d.id !== deviceId);
    await AsyncStorage.setItem(CONNECTED_DEVICES_KEY, JSON.stringify(updatedDevices));
  } catch (error) {
    console.error("Error removing connected device:", error);
    throw error;
  }
}

export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

export function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}
