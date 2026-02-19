# Barcode & RFID Scanner App - Design Guidelines

## Brand Identity
**Purpose**: Industrial scanning utility for warehouse/inventory management - scan barcodes and RFID tags, track history, prevent duplicates.

**Aesthetic Direction**: Industrial/Utilitarian - High contrast, functional, data-focused interface. Think warehouse scanner meets modern Android design. Bold typography, clear hierarchy, emphasis on readability and speed of use.

**Memorable Element**: Prominent scan buttons with distinctive styling; real-time output logs that feel like live data streams.

## Navigation Architecture
**Root Navigation**: Tab Navigation (3 tabs)
- RFID Scanner (default tab)
- Barcode Scanner
- History

**Screen List**:
1. RFID Scanner - Scan EPC tags, view output log, track total scans
2. Barcode Scanner - Manual input field, scan button, output log
3. History - Combined log of all scans (RFID + manual/barcode entries)

## Screen-by-Screen Specifications

### 1. RFID Scanner Screen
**Purpose**: Scan RFID EPC tags, display filtered results (max 7 unique tags), show duplicate warnings

**Layout**:
- Header: Transparent, title "RFID Scanner", right button "Clear All"
- Main content (not scrollable):
  - Top section: Large "START SCAN" button (toggles to "STOP SCAN")
  - Middle section: EPC Filter Display (7 lines max, shows unique tags)
  - Bottom section: Output Log (scrollable list, newest on top)
  - Floating badge: Total Read Count (top-right corner)
- Safe area insets: top = headerHeight + 16, bottom = tabBarHeight + 16

**Components**:
- Primary action button (scan toggle)
- EPC tag list (7 max, each tag 1 line, monospace font)
- Duplicate warning banner (appears when duplicate detected, auto-dismisses)
- Output log (timestamp + EPC tag + status)
- Total count badge (circular, floating)

**Empty State**: "No tags scanned yet" message

---

### 2. Barcode Scanner Screen
**Purpose**: Manual barcode entry via text field, native scanner trigger, output log

**Layout**:
- Header: Transparent, title "Barcode Scanner", right button "Clear Log"
- Main content (scrollable):
  - Top section: Text input field (barcode entry)
  - Middle section: "SCAN BARCODE" button
  - Bottom section: Output Log (scrollable list)
- Safe area insets: top = headerHeight + 16, bottom = tabBarHeight + 16

**Components**:
- Text input field (large, monospace, centered placeholder "Enter barcode")
- Primary action button (triggers native scanner)
- Output log (timestamp + barcode value)

**Empty State**: "No barcodes scanned" message

---

### 3. History Screen
**Purpose**: View all past scans (RFID + Barcode) with timestamps and source type

**Layout**:
- Header: Transparent, title "History", right button "Clear All"
- Main content: Scrollable list
- Safe area insets: top = headerHeight + 16, bottom = tabBarHeight + 16

**Components**:
- List items with:
  - Timestamp (top-left, secondary text)
  - Value (large, bold, monospace)
  - Source badge ("RFID" or "Manual/Barcode", pill-shaped, color-coded)
  - Divider line between items

**Empty State**: Illustration (empty-history.png) with "No scan history yet"

---

## Color Palette
**Primary**: #FF6B00 (Industrial orange - scan buttons, active states)
**Secondary**: #1A1A1A (Dark charcoal - text, headers)
**Surface**: #FFFFFF (White - card backgrounds)
**Background**: #F5F5F5 (Light gray - screen background)
**Success**: #00C853 (Green - successful scans)
**Error**: #D32F2F (Red - duplicate warnings, errors)
**Warning**: #FFA726 (Amber - alerts)
**Text Primary**: #212121 (Dark gray)
**Text Secondary**: #757575 (Medium gray)
**Border**: #E0E0E0 (Light gray borders)

## Typography
**Font**: Roboto (Android system font)
- **Title**: Roboto Bold, 24sp
- **Heading**: Roboto Medium, 18sp
- **Body**: Roboto Regular, 16sp
- **Caption**: Roboto Regular, 14sp
- **Monospace** (for codes): Roboto Mono, 16sp

## Visual Design
- Scan buttons: Rounded rectangles (12dp radius), fill primary color, white text
  - Shadow: elevation 4dp
  - Pressed state: Darken 10%
- EPC/Barcode display: Monospace font in outlined containers
- Output logs: Card-based list with subtle dividers
- Duplicate warning: Banner at top with error color background, white text, auto-dismiss after 3s
- Total count badge: Circular (48dp), primary color, white text, shadow elevation 6dp

## Assets to Generate
1. **icon.png** - App icon featuring stylized barcode/RFID wave symbol, orange and dark gray, WHERE USED: Device home screen
2. **splash-icon.png** - Same as icon.png but larger, WHERE USED: App launch screen
3. **empty-history.png** - Minimalist illustration of empty clipboard/scanner, light gray, WHERE USED: History screen empty state
4. **barcode-icon.svg** - Simple barcode icon for tab bar, WHERE USED: Barcode tab
5. **rfid-icon.svg** - RFID wave icon for tab bar, WHERE USED: RFID tab
6. **history-icon.svg** - Clock/list icon for tab bar, WHERE USED: History tab