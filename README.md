# Hamro Parking Management System

## Description

Hamro Parking is a browser-based parking management system for small parking facilities. It helps operators manage parking slots, register and track vehicles, configure parking fees, record payments, and export reports.

The application is built with HTML, CSS, and JavaScript. It runs directly in the browser and stores data in `localStorage`, so no database or backend server is required.

## Features

- Dashboard with occupied, available, and occupied slot counts
- Daily check-in, checkout, and revenue summaries
- Create, search, and remove parking slots
- Vehicle check-in and checkout
- Vehicle number plate scanning with camera support
- Search and filter active or completed vehicle records
- Individual hourly rates for:
  - Bike
  - Scooter
  - Car
  - SUV / Jeep
  - Van / Minibus
  - Pickup
  - Bus
  - Truck
  - Other / custom vehicle types
- Configurable grace period
- Automatic parking charge calculation
- Cash and QR payment support
- Payment history and daily revenue statistics
- CSV export for vehicle records
- Facility name and QR payment image settings
- Responsive desktop and mobile navigation

## How It Works

1. **Open the app**
   - The dashboard shows parking capacity and today's activity.

2. **Manage slots**
   - Go to **Slot Management** to add or remove parking slots.
   - Available slots can be used for vehicle check-in.

3. **Check in a vehicle**
   - Select an available slot.
   - Enter the number plate or use the camera scanner.
   - Select the vehicle type and confirm check-in.

4. **Configure parking fees**
   - Open **Fee Management**.
   - Set the grace period and hourly rate for each vehicle type.
   - Save the rates to apply them to future and active parking sessions.

5. **Complete checkout**
   - Open a vehicle record or select an occupied slot.
   - Review the parking duration and calculated charge.
   - Choose Cash or QR payment and confirm checkout.

6. **Review reports**
   - Use the dashboard, fee history, and reports page to review activity.
   - Export vehicle records to CSV when required.

## Project Structure

```text
parking-management/
├── assets/
│   └── icon-logo.png
├── index.html
├── script.js
├── style.css
└── README.md
```

## Running the Project

### Option 1: Open directly

Open `index.html` in a modern browser.

### Option 2: Use a local server

Run a local server from the project folder:

```powershell
python -m http.server 4173
```

Then open:

```text
http://127.0.0.1:4173
```

Using a local server is recommended for camera features and consistent browser behavior.

## Camera and Number Plate Scanning

Number plate scanning requires:

- A browser that supports camera access
- Permission to use the camera
- HTTPS or `localhost`
- An internet connection to load Tesseract OCR

The operator can always enter the number plate manually if camera scanning is unavailable.

## Data Storage

Data is saved in the browser using `localStorage`:

- Parking slots
- Vehicle records
- Payments
- Fee settings
- Facility name
- Uploaded QR payment image

Data is specific to the browser and domain being used. Clearing browser storage removes saved records. Export reports regularly to keep a backup.

## Browser Compatibility

Use a current version of Chrome, Edge, Firefox, or Safari. Camera scanning may be limited by browser, device, and security settings.

## License

This project is available for educational and internal facility management use.
