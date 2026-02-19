import React from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import RFIDScannerScreen from "@/screens/RFIDScannerScreen";
import { HeaderTitle } from "@/components/HeaderTitle";
import { useScreenOptions } from "@/hooks/useScreenOptions";

export type RFIDStackParamList = {
  RFIDScanner: undefined;
};

const Stack = createNativeStackNavigator<RFIDStackParamList>();

export default function RFIDStackNavigator() {
  const screenOptions = useScreenOptions();

  return (
    <Stack.Navigator screenOptions={screenOptions}>
      <Stack.Screen
        name="RFIDScanner"
        component={RFIDScannerScreen}
        options={{
          headerTitle: () => <HeaderTitle title="RFID Scanner" />,
        }}
      />
    </Stack.Navigator>
  );
}
