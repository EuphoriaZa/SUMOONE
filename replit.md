# ALL IN SUMO ONE

## Overview

ALL IN SUMO ONE is a cross-platform mobile application built with Expo/React Native for industrial barcode and RFID tag scanning. The app targets warehouse and inventory management use cases, allowing users to scan RFID EPC tags and barcodes, track scan history, integrate with Zoho Inventory, and prevent duplicate entries. The application follows an industrial/utilitarian design aesthetic with high contrast and data-focused interfaces.

## Recent Changes (January 2026)

- **App Renamed**: Changed from "Scanner Pro" to "ALL IN SUMO ONE"
- **Connected Devices**: Real-time detection of external scanners based on scan activity
- **Zoho Inventory Integration**: Push/pull functionality with stock adjustment capabilities
- **EPC Tag Limit**: Set to 50 unique tags maximum with visual indicator
- **Enhanced RFID Scanner**: Multi-tag mode toggle, signal strength slider, reads/second counter
- **History Management**: Copy, Share, and Delete actions for each entry
- **Button Fix**: Converted all interactive elements to Pressable for cross-platform compatibility

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: Expo SDK 54 with React Native 0.81
- **Navigation**: React Navigation v7 with a nested structure:
  - Root Stack Navigator → Main Tab Navigator → Individual Stack Navigators per tab
  - Three main tabs: RFID Scanner, Barcode Scanner, History
- **State Management**: React Query for server state, React useState for local UI state
- **Styling**: StyleSheet-based styling with a centralized theme system in `client/constants/theme.ts`
- **Animations**: React Native Reanimated for smooth UI transitions

### Directory Structure
- `client/` - All React Native frontend code
  - `components/` - Reusable UI components (Button, Card, ThemedText, ThemedView)
  - `screens/` - Screen components for each tab
    - `RFIDScannerScreen.tsx` - RFID scanning with multi-tag mode, signal strength, duplicate detection
    - `BarcodeScannerScreen.tsx` - Manual barcode entry with output log
    - `HistoryScreen.tsx` - Scan history with Copy/Share/Delete actions
  - `navigation/` - Navigation configuration and stack navigators
  - `hooks/` - Custom React hooks (useTheme, useScreenOptions)
  - `lib/` - Utilities including API client and local storage
  - `constants/` - Theme colors, spacing, typography
- `server/` - Express.js backend
- `shared/` - Shared types and database schema
- `assets/` - Images and static assets

### Backend Architecture
- **Framework**: Express.js v5 with TypeScript
- **Architecture**: Simple REST API structure with routes registered in `server/routes.ts`
- **Storage**: Currently uses in-memory storage (`MemStorage` class) with interface designed for easy database swap
- **Database Schema**: Drizzle ORM with PostgreSQL schema defined in `shared/schema.ts`

### Data Storage
- **Local Storage**: AsyncStorage for persisting scan history on device (`client/lib/storage.ts`)
- **Server Database**: PostgreSQL via Drizzle ORM (schema ready, not yet connected to storage layer)
- **Data Model**: Scan entries include id, value, type (rfid/barcode/manual), and timestamp

### Platform Support
- iOS, Android, and Web (Expo web output mode: single)
- Platform-specific adaptations for keyboard handling, blur effects, and haptic feedback

## Key Features

### RFID Scanner Screen
- **Connected Devices**: Real-time detection of external RFID readers based on scan activity, shows signal strength
- **Zoho Inventory Integration**: 
  - Connect with Organization ID and Access Token
  - Pull: Fetch inventory data from Zoho
  - Push: Send scanned tags to Zoho Inventory
  - Stock Adjustment: Tap any item to add or remove stock quantities
- **Stats Display**: Total reads, unique tags count (with limit indicator X/50), reads per second
- **Multi-Tag Mode**: Toggle between single scan (stops after one tag) and continuous scanning
- **Signal Strength**: Adjustable slider from 10-100% (simulated for external hardware)
- **EPC Tag Limit**: Maximum 50 unique tags with visual indicator
- **EPC Tags List**: Up to 50 unique tags displayed with full EPC values
- **Duplicate Detection**: Visual warning banner when duplicate tag scanned
- **Output Log**: Real-time log showing all scan attempts with status (NEW TAG/DUPLICATE)

### Barcode Scanner Screen
- **Manual Entry**: Text input field for typing or receiving barcode data from external scanner
- **Output Log**: List of all scanned barcodes with timestamps
- **Total Scans Counter**: Shows number of barcodes entered in current session

### History Screen
- **Statistics**: Total entries, RFID count, Barcode count
- **Entry Management**: 
  - Copy: Copy scan value to clipboard
  - Share: Share via system share sheet
  - Delete: Remove individual entries
- **Clear All**: Delete entire history
- **Pull to Refresh**: Reload history from storage

## External Dependencies

### Core Framework
- **Expo SDK 54**: Managed React Native workflow with expo-blur, expo-haptics, expo-clipboard, expo-image
- **React 19.1**: Latest React with experimental React Compiler enabled

### Navigation & UI
- **@react-navigation/native v7**: Navigation framework
- **@react-navigation/bottom-tabs**: Tab navigation
- **@react-native-community/slider**: Signal strength control
- **react-native-reanimated**: Animation library
- **react-native-gesture-handler**: Touch gesture handling
- **react-native-keyboard-controller**: Keyboard-aware components

### Data & State
- **@tanstack/react-query v5**: Server state management and caching
- **@react-native-async-storage/async-storage**: Local device storage

### Backend & Database
- **Express v5**: HTTP server
- **Drizzle ORM**: Database toolkit with PostgreSQL dialect
- **pg**: PostgreSQL client
- **Zod**: Schema validation (via drizzle-zod)

### Development Tools
- **TypeScript**: Type checking with strict mode
- **tsx**: TypeScript execution for server
- **esbuild**: Server bundling for production
- **Prettier & ESLint**: Code formatting and linting

## Color Palette
- **Primary**: #FF6B00 (Industrial orange)
- **Success**: #00C853 (Green for successful scans)
- **Error**: #D32F2F (Red for duplicates/warnings)
- **Warning**: #FFA726 (Amber for alerts)
