import React from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import BarcodeScannerScreen from "@/screens/BarcodeScannerScreen";
import { useScreenOptions } from "@/hooks/useScreenOptions";

export type BarcodeStackParamList = {
  BarcodeScanner: undefined;
};

const Stack = createNativeStackNavigator<BarcodeStackParamList>();

export default function BarcodeStackNavigator() {
  const screenOptions = useScreenOptions();

  return (
    <Stack.Navigator screenOptions={screenOptions}>
      <Stack.Screen
        name="BarcodeScanner"
        component={BarcodeScannerScreen}
        options={{
          title: "Barcode Scanner",
        }}
      />
    </Stack.Navigator>
  );
}
