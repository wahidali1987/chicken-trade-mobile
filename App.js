import 'react-native-reanimated';
import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createDrawerNavigator } from '@react-navigation/drawer';

import { AppProvider, useApp } from './src/context/AppContext';
import { colors } from './src/theme';
import CustomDrawerContent from './src/components/CustomDrawerContent';

import AuthScreen from './src/screens/AuthScreen';
import TraderHomeScreen from './src/screens/TraderHomeScreen';
import NewOrderScreen from './src/screens/NewOrderScreen';
import OrderDetailScreen from './src/screens/OrderDetailScreen';
import LoadingWeighingScreen from './src/screens/LoadingWeighingScreen';
import DeliveryWeighingScreen from './src/screens/DeliveryWeighingScreen';
import ExpensesScreen from './src/screens/ExpensesScreen';
import VehicleScreen from './src/screens/VehicleScreen';
import StaffHomeScreen from './src/screens/StaffHomeScreen';
import SummaryScreen from './src/screens/SummaryScreen';
import ManageFarmersScreen from './src/screens/ManageFarmersScreen';
import ManageCustomersScreen from './src/screens/ManageCustomersScreen';
import ManageStaffScreen from './src/screens/ManageStaffScreen';
import PartyHistoryScreen from './src/screens/PartyHistoryScreen';
import SyncScreen from './src/screens/SyncScreen';

const Stack = createNativeStackNavigator();
const Drawer = createDrawerNavigator();

// Screens that multiple stacks need to reach (order detail, weighing,
// vehicle, expenses) are registered on each stack so any flow (trader,
// staff, or the farmer/customer history screens) can navigate into them.
function sharedScreens(stack, t) {
  return (
    <>
      <stack.Screen
        name="OrderDetail"
        component={OrderDetailScreen}
        options={{ title: t('nav_orderDetail') }}
      />
      <stack.Screen
        name="LoadingWeighing"
        component={LoadingWeighingScreen}
        options={{ title: t('nav_loadingWajan') }}
      />
      <stack.Screen
        name="DeliveryWeighing"
        component={DeliveryWeighingScreen}
        options={{ title: t('nav_deliveryWajan') }}
      />
      <stack.Screen name="Expenses" component={ExpensesScreen} options={{ title: t('nav_expenses') }} />
      <stack.Screen name="Vehicle" component={VehicleScreen} options={{ title: t('nav_vehicle') }} />
    </>
  );
}

function TraderStack() {
  const { t } = useApp();
  return (
    <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen
        name="TraderHome"
        component={TraderHomeScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen name="NewOrder" component={NewOrderScreen} options={{ title: t('newOrder_title') }} />
      {sharedScreens(Stack, t)}
    </Stack.Navigator>
  );
}

function StaffStack() {
  const { t } = useApp();
  return (
    <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen
        name="StaffHome"
        component={StaffHomeScreen}
        options={{ headerShown: false }}
      />
      {sharedScreens(Stack, t)}
    </Stack.Navigator>
  );
}

function SummaryStack() {
  return (
    <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen
        name="SummaryHome"
        component={SummaryScreen}
        options={{ headerShown: false }}
      />
    </Stack.Navigator>
  );
}

function FarmersStack() {
  const { t } = useApp();
  return (
    <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen
        name="ManageFarmers"
        component={ManageFarmersScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen name="PartyHistory" component={PartyHistoryScreen} options={{ title: t('nav_history') }} />
      {sharedScreens(Stack, t)}
    </Stack.Navigator>
  );
}

function CustomersStack() {
  const { t } = useApp();
  return (
    <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen
        name="ManageCustomers"
        component={ManageCustomersScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen name="PartyHistory" component={PartyHistoryScreen} options={{ title: t('nav_history') }} />
      {sharedScreens(Stack, t)}
    </Stack.Navigator>
  );
}

function StaffManageStack() {
  return (
    <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen
        name="ManageStaff"
        component={ManageStaffScreen}
        options={{ headerShown: false }}
      />
    </Stack.Navigator>
  );
}

function RootNavigator() {
  const { session, t } = useApp();

  if (!session) {
    return <AuthScreen />;
  }

  if (session.role === 'staff') {
    return (
      <Drawer.Navigator
        screenOptions={{ headerShown: false }}
        drawerContent={(props) => <CustomDrawerContent {...props} />}
      >
        <Drawer.Screen name="Staff" component={StaffStack} options={{ title: t('nav_myOrders') }} />
        <Drawer.Screen name="Sync" component={SyncScreen} options={{ title: t('sync_title') }} />
      </Drawer.Navigator>
    );
  }

  return (
    <Drawer.Navigator
      screenOptions={{ headerShown: false }}
      drawerContent={(props) => <CustomDrawerContent {...props} />}
    >
      <Drawer.Screen name="Trader" component={TraderStack} options={{ title: t('nav_orders') }} />
      <Drawer.Screen name="Summary" component={SummaryStack} options={{ title: t('nav_summary') }} />
      <Drawer.Screen name="Farmers" component={FarmersStack} options={{ title: t('nav_farmers') }} />
      <Drawer.Screen name="Customers" component={CustomersStack} options={{ title: t('nav_customers') }} />
      <Drawer.Screen name="StaffManage" component={StaffManageStack} options={{ title: t('nav_staffManage') }} />
      <Drawer.Screen name="Sync" component={SyncScreen} options={{ title: t('sync_title') }} />
    </Drawer.Navigator>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppProvider>
          <NavigationContainer>
            <StatusBar style="dark" />
            <RootNavigator />
          </NavigationContainer>
        </AppProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
