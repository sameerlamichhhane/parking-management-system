
const STORAGE = {
  slots: "hp_slots",
  vehicles: "hp_vehicles",
  payments: "hp_payments",
  rates: "hp_rates",
  facility: "hp_facility",
  qr: "hp_qr"
};

const defaultSlots = Array.from({ length: 20 }, (_, i) => ({
  id: `slot-${i + 1}`,
  name: `A-${String(i + 1).padStart(2, "0")}`
}));

const defaultRates = {
  grace: 10,
  bike: 20,
  scooter: 20,
  car: 50,
  suv: 50,
  van: 40,
  pickup: 40,
  bus: 80,
  truck: 100,
  other: 30
};

let slots = load(STORAGE.slots, defaultSlots);
let vehicles = load(STORAGE.vehicles, []);
let payments = load(STORAGE.payments, []);
let rates = normalizeRates(load(STORAGE.rates, defaultRates));
let facilityName = load(STORAGE.facility, "Hamro Parking");
let qrImage = load(STORAGE.qr, "");
let selectedCheckoutVehicle = null;
let plateStream = null;
let plateWorker = null;
let plateScanToken = 0;
let plateScanTimer = null;
let tesseractLoadPromise = null;

function load(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : structuredClone(fallback);
  } catch {
    return structuredClone(fallback);
  }
}

function normalizeRates(savedRates) {
  const saved = savedRates && typeof savedRates === "object" ? savedRates : {};
  const bike = Number(saved.bike ?? defaultRates.bike);
  const car = Number(saved.car ?? defaultRates.car);
  const other = Number(saved.other ?? defaultRates.other);

  return {
    grace: Math.max(0, Number(saved.grace ?? defaultRates.grace)),
    bike,
    scooter: Math.max(0, Number(saved.scooter ?? bike)),
    car,
    suv: Math.max(0, Number(saved.suv ?? car)),
    van: Math.max(0, Number(saved.van ?? other)),
    pickup: Math.max(0, Number(saved.pickup ?? other)),
    bus: Math.max(0, Number(saved.bus ?? other)),
    truck: Math.max(0, Number(saved.truck ?? other)),
    other
  };
}

function saveAll() {
  localStorage.setItem(STORAGE.slots, JSON.stringify(slots));
  localStorage.setItem(STORAGE.vehicles, JSON.stringify(vehicles));
  localStorage.setItem(STORAGE.payments, JSON.stringify(payments));
  localStorage.setItem(STORAGE.rates, JSON.stringify(rates));
  localStorage.setItem(STORAGE.facility, JSON.stringify(facilityName));
  localStorage.setItem(STORAGE.qr, JSON.stringify(qrImage));
}

function money(amount) {
  return "NPR " + Number(amount || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2
  });
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function dateTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-NP", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function sameDay(value) {
  if (!value) return false;
  const date = new Date(value);
  const today = new Date();
  return date.toDateString() === today.toDateString();
}

function activeVehicleForSlot(slotId) {
  return vehicles.find(v => v.slotId === slotId && v.status === "active");
}

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function openModal(id) {
  document.getElementById(id).classList.add("open");
}

function closeModal(id) {
  document.getElementById(id).classList.remove("open");
  if (id === "checkin-modal") stopPlateScan();
}

function navigate(page) {
  document.querySelectorAll(".page").forEach(section => {
    section.classList.toggle("active", section.id === `page-${page}`);
  });

  document.querySelectorAll(".nav-link").forEach(button => {
    button.classList.toggle("active", button.dataset.page === page);
  });

  const labels = {
    overview: "Overview",
    slots: "Slot management",
    vehicles: "Vehicles",
    fees: "Fee management",
    reports: "Reports",
    settings: "Settings"
  };

  document.getElementById("page-title").textContent = labels[page] || "Overview";
  document.getElementById("breadcrumb-page").textContent = labels[page] || "Overview";
  renderAll();
}

function renderAll() {
  renderOverview();
  renderSlots();
  renderVehicles();
  renderFees();
  renderReports();
  renderSettings();
}

function renderOverview() {
  const total = slots.length;
  const occupied = slots.filter(slot => Boolean(activeVehicleForSlot(slot.id))).length;
  const available = total - occupied;
  const percentage = total ? Math.round((occupied / total) * 100) : 0;

  const todayVehicles = vehicles.filter(v => sameDay(v.checkIn));
  const todayCheckouts = vehicles.filter(v => sameDay(v.checkOut));
  const todayPayments = payments.filter(p => sameDay(p.date));
  const revenue = todayPayments.reduce((sum, p) => sum + Number(p.amount), 0);
  const cash = todayPayments.filter(p => p.method === "Cash").reduce((sum, p) => sum + Number(p.amount), 0);
  const qr = todayPayments.filter(p => p.method === "QR").reduce((sum, p) => sum + Number(p.amount), 0);

  document.getElementById("stat-total").textContent = total;
  document.getElementById("stat-available").textContent = available;
  document.getElementById("stat-occupied").textContent = occupied;
  document.getElementById("stat-revenue").textContent = money(revenue);
  document.getElementById("occupancy-percent").textContent = `${percentage}%`;
  document.getElementById("occupancy-fill").style.width = `${percentage}%`;
  document.getElementById("legend-available").textContent = available;
  document.getElementById("legend-occupied").textContent = occupied;
  document.getElementById("summary-checkins").textContent = todayVehicles.length;
  document.getElementById("summary-checkouts").textContent = todayCheckouts.length;
  document.getElementById("summary-cash").textContent = money(cash);
  document.getElementById("summary-qr").textContent = money(qr);

  const active = vehicles.filter(v => v.status === "active").slice().reverse().slice(0, 6);
  const tbody = document.getElementById("overview-vehicles");

  tbody.innerHTML = active.length ? active.map(v => `
    <tr>
      <td class="vehicle-name">${escapeHTML(v.type)}</td>
      <td>${escapeHTML(v.registration)}</td>
      <td>${escapeHTML(slotName(v.slotId))}</td>
      <td>${dateTime(v.checkIn)}</td>
      <td><span class="status-pill status-active">Parked</span></td>
    </tr>
  `).join("") : emptyRow(5, "No vehicles are currently parked.");
}

function slotName(slotId) {
  return slots.find(slot => slot.id === slotId)?.name || "Removed slot";
}

function renderSlots() {
  const grid = document.getElementById("slots-grid");
  const search = (document.getElementById("slot-search").value || "").toLowerCase();
  const filter = document.getElementById("slot-filter").value;

  const filtered = slots.filter(slot => {
    const vehicle = activeVehicleForSlot(slot.id);
    const status = vehicle ? "occupied" : "available";
    return slot.name.toLowerCase().includes(search) &&
      (filter === "all" || filter === status);
  });

  grid.innerHTML = filtered.length ? filtered.map(slot => {
    const vehicle = activeVehicleForSlot(slot.id);
    const status = vehicle ? "occupied" : "available";
    return `
      <div class="slot-card ${status}">
        <button class="slot-remove" type="button" data-remove-slot="${escapeHTML(slot.id)}" title="Remove slot" aria-label="Remove ${escapeHTML(slot.name)}">×</button>
        <button class="slot-main" type="button" data-slot-action="${escapeHTML(slot.id)}" style="border:0;background:transparent;text-align:left;padding:0;width:100%;color:inherit">
          <span class="slot-name">${escapeHTML(slot.name)}</span>
          <span class="slot-state">${vehicle ? "Occupied" : "Available"}</span>
          ${vehicle ? `<span class="slot-vehicle">${escapeHTML(vehicle.registration)}</span>` : `<span class="slot-vehicle">Select to check in</span>`}
        </button>
      </div>
    `;
  }).join("") : `<div class="empty-state">No slots match your search.</div>`;
}

function renderVehicles() {
  const search = (document.getElementById("vehicle-search").value || "").toLowerCase();
  const filter = document.getElementById("vehicle-filter").value;

  const filtered = vehicles.filter(v => {
    const matchesSearch = [v.registration, v.type, slotName(v.slotId)]
      .some(value => String(value).toLowerCase().includes(search));
    return matchesSearch && (filter === "all" || v.status === filter);
  }).slice().reverse();

  document.getElementById("vehicles-table").innerHTML = filtered.length
    ? filtered.map(v => `
      <tr>
        <td class="vehicle-name">${escapeHTML(v.type)}</td>
        <td>${escapeHTML(v.registration)}</td>
        <td>${escapeHTML(slotName(v.slotId))}</td>
        <td>${dateTime(v.checkIn)}</td>
        <td>${dateTime(v.checkOut)}</td>
        <td><span class="status-pill ${v.status === "active" ? "status-active" : "status-completed"}">${v.status === "active" ? "Parked" : "Completed"}</span></td>
        <td>${v.status === "active" ? `<button class="table-action" data-checkout="${escapeHTML(v.id)}">Checkout</button>` : "—"}</td>
      </tr>
    `).join("")
    : emptyRow(7, "No vehicle records found.");
}

function renderFees() {
  const cash = payments.filter(p => p.method === "Cash");
  const qr = payments.filter(p => p.method === "QR");
  const totalCash = cash.reduce((sum, p) => sum + Number(p.amount), 0);
  const totalQR = qr.reduce((sum, p) => sum + Number(p.amount), 0);

  document.getElementById("fee-transactions").textContent = payments.length;
  document.getElementById("fee-cash").textContent = money(totalCash);
  document.getElementById("fee-qr").textContent = money(totalQR);

  document.getElementById("payments-table").innerHTML = payments.length
    ? payments.slice().reverse().map(p => `
      <tr>
        <td>${dateTime(p.date)}</td>
        <td class="vehicle-name">${escapeHTML(p.type || vehicles.find(v => v.id === p.vehicleId)?.type || "—")}</td>
        <td>${escapeHTML(p.registration)}</td>
        <td>${escapeHTML(p.duration)}</td>
        <td>${money(p.amount)}</td>
        <td>${escapeHTML(p.method)}</td>
      </tr>
    `).join("")
    : emptyRow(6, "No payment records yet.");

  document.getElementById("grace-minutes").value = rates.grace;
  document.getElementById("rate-bike").value = rates.bike;
  document.getElementById("rate-scooter").value = rates.scooter;
  document.getElementById("rate-car").value = rates.car;
  document.getElementById("rate-suv").value = rates.suv;
  document.getElementById("rate-van").value = rates.van;
  document.getElementById("rate-pickup").value = rates.pickup;
  document.getElementById("rate-bus").value = rates.bus;
  document.getElementById("rate-truck").value = rates.truck;
  document.getElementById("rate-other").value = rates.other;
}

function renderReports() {
  const completed = vehicles.filter(v => v.status === "completed").length;
  const active = vehicles.filter(v => v.status === "active").length;
  const totalRevenue = payments.reduce((sum, p) => sum + Number(p.amount), 0);

  document.getElementById("report-vehicles").textContent = vehicles.length;
  document.getElementById("report-completed").textContent = completed;
  document.getElementById("report-revenue").textContent = money(totalRevenue);
  document.getElementById("report-slots").textContent = slots.length;
  document.getElementById("report-active").textContent = active;
  document.getElementById("report-cash-count").textContent = payments.filter(p => p.method === "Cash").length;
  document.getElementById("report-qr-count").textContent = payments.filter(p => p.method === "QR").length;
}

function renderSettings() {
  document.getElementById("facility-name").value = facilityName;
  const preview = document.getElementById("qr-preview");
  const empty = document.getElementById("qr-empty");
  const remove = document.getElementById("remove-qr");

  if (qrImage) {
    preview.src = qrImage;
    preview.hidden = false;
    empty.hidden = true;
    remove.hidden = false;
  } else {
    preview.removeAttribute("src");
    preview.hidden = true;
    empty.hidden = false;
    remove.hidden = true;
  }
}

function emptyRow(columns, message) {
  return `<tr><td colspan="${columns}" style="text-align:center;padding:28px;color:#9299a2">${message}</td></tr>`;
}

/* SLOT MANAGEMENT */

function startCheckin(slotId) {
  const slot = slots.find(item => item.id === slotId);
  if (!slot) return;

  if (activeVehicleForSlot(slotId)) {
    startCheckout(activeVehicleForSlot(slotId).id);
    return;
  }

  document.getElementById("checkin-form").reset();
  updateCustomVehicleField();
  document.getElementById("checkin-slot").value = slotId;
  document.getElementById("checkin-slot-label").textContent = `Selected slot: ${slot.name}`;
  openModal("checkin-modal");
  document.getElementById("vehicle-registration").focus();
}

function addSlot(name) {
  const cleanName = name.trim();
  if (!cleanName) return;

  const exists = slots.some(slot => slot.name.toLowerCase() === cleanName.toLowerCase());
  if (exists) {
    showToast("A slot with this name already exists.");
    return;
  }

  slots.push({
    id: `slot-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    name: cleanName
  });

  saveAll();
  renderAll();
  closeModal("slot-modal");
  document.getElementById("slot-form").reset();
  showToast("Parking slot added.");
}

function removeSlot(slotId) {
  const slot = slots.find(item => item.id === slotId);
  if (!slot) return;

  if (activeVehicleForSlot(slotId)) {
    showToast("Checkout the vehicle before removing this slot.");
    return;
  }

  if (!confirm(`Remove parking slot "${slot.name}"?`)) return;

  slots = slots.filter(item => item.id !== slotId);
  saveAll();
  renderAll();
  showToast("Parking slot removed.");
}

/* VEHICLE CHECK-IN */

function vehicleRateCategory(type) {
  const normalizedType = String(type).toLowerCase();
  if (normalizedType === "bike" || normalizedType === "motorcycle") return "bike";
  if (normalizedType === "scooter") return "scooter";
  if (normalizedType === "car") return "car";
  if (normalizedType === "suv" || normalizedType === "suv / jeep") return "suv";
  if (normalizedType === "van" || normalizedType === "van / minibus") return "van";
  if (normalizedType === "pickup") return "pickup";
  if (normalizedType === "bus") return "bus";
  if (normalizedType === "truck") return "truck";
  return "other";
}

function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!tesseractLoadPromise) {
    tesseractLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      script.onload = () => resolve(window.Tesseract);
      script.onerror = () => {
        tesseractLoadPromise = null;
        reject(new Error("Could not load the plate reader. Check your internet connection and try again."));
      };
      document.head.appendChild(script);
    });
  }
  return tesseractLoadPromise;
}

async function startPlateScan() {
  if (plateStream) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast("Camera scanning requires a supported browser and a secure connection (HTTPS).");
    return;
  }

  const token = ++plateScanToken;
  const scanner = document.getElementById("plate-scanner");
  const video = document.getElementById("plate-camera");
  const status = document.getElementById("plate-scan-status");
  scanner.hidden = false;
  status.textContent = "Allow camera access to start scanning.";

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
    if (token !== plateScanToken) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }

    plateStream = stream;
    video.srcObject = stream;
    await video.play();
    status.textContent = "Loading Nepali and English plate recognition…";

    const tesseract = await loadTesseract();
    if (token !== plateScanToken) return;
    if (!plateWorker) plateWorker = await tesseract.createWorker("eng+nep");
    if (token !== plateScanToken) return;

    status.textContent = "Hold the number plate inside the frame.";
    scanPlateFrame(token);
  } catch (error) {
    if (token === plateScanToken) {
      stopPlateScan();
      const message = error.name === "NotAllowedError"
        ? "Camera permission was denied. Allow camera access or type the plate instead."
        : error.message || "Unable to start number plate scanning.";
      showToast(message);
    }
  }
}

async function scanPlateFrame(token) {
  if (token !== plateScanToken || !plateWorker) return;
  const video = document.getElementById("plate-camera");
  const status = document.getElementById("plate-scan-status");

  try {
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
      const { data: { text } } = await plateWorker.recognize(canvas);
      const candidates = text.split(/\r?\n/)
        .map(line => line.replace(/[^A-Z0-9\u0900-\u097F -]/gi, " ").replace(/\s+/g, " ").trim())
        .filter(line => line.length >= 6)
        .sort((a, b) => {
          const digitsA = (a.match(/[0-9\u0966-\u096f]/g) || []).length;
          const digitsB = (b.match(/[0-9\u0966-\u096f]/g) || []).length;
          return digitsB - digitsA || b.length - a.length;
        });
      const plate = candidates.find(line => (line.match(/[0-9\u0966-\u096f]/g) || []).length >= 3);

      if (plate) {
        document.getElementById("vehicle-registration").value = plate;
        stopPlateScan();
        document.getElementById("vehicle-registration").focus();
        showToast("Plate detected. Check it and correct any mistakes.");
        return;
      }
    }
  } catch (error) {
    if (token === plateScanToken) {
      status.textContent = error.message || "The plate could not be read.";
      stopPlateScan();
      showToast("Number plate recognition failed. You can type the plate instead.");
    }
    return;
  }

  if (token === plateScanToken) {
    plateScanTimer = setTimeout(() => scanPlateFrame(token), 1200);
  }
}

function stopPlateScan() {
  plateScanToken += 1;
  clearTimeout(plateScanTimer);
  plateScanTimer = null;
  if (plateStream) {
    plateStream.getTracks().forEach(track => track.stop());
    plateStream = null;
  }
  const video = document.getElementById("plate-camera");
  if (video) video.srcObject = null;
  const scanner = document.getElementById("plate-scanner");
  if (scanner) scanner.hidden = true;
}

function updateCustomVehicleField() {
  const isCustom = document.getElementById("vehicle-type").value === "custom";
  const field = document.getElementById("custom-vehicle-field");
  const input = document.getElementById("custom-vehicle-type");
  field.hidden = !isCustom;
  input.required = isCustom;
  if (!isCustom) input.value = "";
}

document.getElementById("checkin-form").addEventListener("submit", event => {
  event.preventDefault();

  const slotId = document.getElementById("checkin-slot").value;
  const registration = document.getElementById("vehicle-registration").value.trim().replace(/\s+/g, " ").toLocaleUpperCase();
  const selectedType = document.getElementById("vehicle-type").value;
  const customType = document.getElementById("custom-vehicle-type").value.trim();
  const type = selectedType === "custom" ? customType : selectedType;

  if (!type) {
    showToast("Enter a custom vehicle type.");
    document.getElementById("custom-vehicle-type").focus();
    return;
  }

  if (!slots.some(slot => slot.id === slotId)) {
    showToast("Selected slot does not exist.");
    return;
  }

  if (activeVehicleForSlot(slotId)) {
    showToast("This slot is already occupied.");
    return;
  }

  if (vehicles.some(v => v.status === "active" && v.registration.toLowerCase() === registration.toLowerCase())) {
    showToast("This vehicle is already checked in.");
    return;
  }

  vehicles.push({
    id: `vehicle-${Date.now()}`,
    slotId,
    registration,
    type,
    rateCategory: selectedType === "custom" ? "other" : vehicleRateCategory(type),
    checkIn: new Date().toISOString(),
    checkOut: null,
    status: "active"
  });

  saveAll();
  renderAll();
  closeModal("checkin-modal");
  showToast("Vehicle checked in successfully.");
});

/* CHECKOUT AND PAYMENT */

function calculateCharge(vehicle) {
  const start = new Date(vehicle.checkIn).getTime();
  const now = Date.now();
  const elapsedMinutes = Math.max(0, (now - start) / 60000);
  const grace = Number(rates.grace) || 0;
  const rateCategory = vehicleRateCategory(vehicle.type);
  const rate = Number(rates[rateCategory]) || 0;

  if (elapsedMinutes <= grace) {
    return { amount: 0, hours: 0, elapsedMinutes };
  }

  const chargeableMinutes = elapsedMinutes - grace;
  const hours = Math.max(1, Math.ceil(chargeableMinutes / 60));
  return { amount: hours * rate, hours, elapsedMinutes };
}

function startCheckout(vehicleId) {
  const vehicle = vehicles.find(v => v.id === vehicleId && v.status === "active");
  if (!vehicle) {
    showToast("Active vehicle record not found.");
    return;
  }

  selectedCheckoutVehicle = vehicle;
  const charge = calculateCharge(vehicle);
  const durationText = formatDuration(charge.elapsedMinutes);

  document.getElementById("checkout-summary").innerHTML = `
    <div><span>Registration</span><strong>${escapeHTML(vehicle.registration)}</strong></div>
    <div><span>Parking slot</span><strong>${escapeHTML(slotName(vehicle.slotId))}</strong></div>
    <div><span>Vehicle type</span><strong>${escapeHTML(vehicle.type)}</strong></div>
    <div><span>Check-in time</span><strong>${dateTime(vehicle.checkIn)}</strong></div>
    <div><span>Parking duration</span><strong>${durationText}</strong></div>
    <div><span>Billable hours</span><strong>${charge.hours}</strong></div>
    <div class="checkout-total"><span>Total amount</span><strong>${money(charge.amount)}</strong></div>
  `;

  document.querySelector('input[name="payment-method"][value="Cash"]').checked = true;
  updateCheckoutPayment();
  openModal("checkout-modal");
}

function formatDuration(minutes) {
  const total = Math.floor(minutes);
  const hours = Math.floor(total / 60);
  const mins = total % 60;

  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours} hr`;
  return `${hours} hr ${mins} min`;
}

function updateCheckoutPayment() {
  const method = document.querySelector('input[name="payment-method"]:checked')?.value;
  const qrPanel = document.getElementById("checkout-qr");
  const qr = document.getElementById("checkout-qr-image");
  const empty = document.getElementById("checkout-qr-empty");

  qrPanel.hidden = method !== "QR";

  if (method === "QR" && qrImage) {
    qr.src = qrImage;
    qr.hidden = false;
    empty.hidden = true;
  } else {
    qr.removeAttribute("src");
    qr.hidden = true;
    empty.hidden = false;
  }
}

document.getElementById("confirm-checkout").addEventListener("click", () => {
  if (!selectedCheckoutVehicle) return;

  const vehicle = vehicles.find(v => v.id === selectedCheckoutVehicle.id);
  if (!vehicle || vehicle.status !== "active") {
    showToast("This parking session is no longer active.");
    closeModal("checkout-modal");
    return;
  }

  const method = document.querySelector('input[name="payment-method"]:checked')?.value || "Cash";

  if (method === "QR" && !qrImage) {
    showToast("Upload a QR image in Settings first.");
    return;
  }

  if (method === "QR" && !confirm("Have you verified that the customer has completed the QR payment?")) {
    return;
  }

  const charge = calculateCharge(vehicle);
  const checkoutTime = new Date().toISOString();

  vehicle.checkOut = checkoutTime;
  vehicle.status = "completed";

  payments.push({
    id: `payment-${Date.now()}`,
    vehicleId: vehicle.id,
    type: vehicle.type,
    registration: vehicle.registration,
    date: checkoutTime,
    duration: formatDuration(charge.elapsedMinutes),
    amount: charge.amount,
    method
  });

  saveAll();
  renderAll();
  closeModal("checkout-modal");
  selectedCheckoutVehicle = null;
  showToast("Checkout completed successfully.");
});

/* RATES */

document.getElementById("rates-form").addEventListener("submit", event => {
  event.preventDefault();

  rates = normalizeRates({
    grace: Math.max(0, Number(document.getElementById("grace-minutes").value)),
    bike: Math.max(0, Number(document.getElementById("rate-bike").value)),
    scooter: Math.max(0, Number(document.getElementById("rate-scooter").value)),
    car: Math.max(0, Number(document.getElementById("rate-car").value)),
    suv: Math.max(0, Number(document.getElementById("rate-suv").value)),
    van: Math.max(0, Number(document.getElementById("rate-van").value)),
    pickup: Math.max(0, Number(document.getElementById("rate-pickup").value)),
    bus: Math.max(0, Number(document.getElementById("rate-bus").value)),
    truck: Math.max(0, Number(document.getElementById("rate-truck").value)),
    other: Math.max(0, Number(document.getElementById("rate-other").value))
  });

  saveAll();
  showToast("Parking rates updated.");
});

/* FACILITY SETTINGS */

document.getElementById("facility-form").addEventListener("submit", event => {
  event.preventDefault();
  facilityName = document.getElementById("facility-name").value.trim() || "Hamro Parking";
  saveAll();
  showToast("Facility information saved.");
});

/* QR IMAGE UPLOAD */

document.getElementById("qr-upload").addEventListener("change", event => {
  const file = event.target.files[0];
  if (!file) return;

  const allowed = ["image/png", "image/jpeg", "image/webp"];
  if (!allowed.includes(file.type)) {
    showToast("Please select a PNG, JPG or WEBP image.");
    event.target.value = "";
    return;
  }

  if (file.size > 2 * 1024 * 1024) {
    showToast("QR image must be smaller than 2 MB.");
    event.target.value = "";
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    qrImage = reader.result;
    saveAll();
    renderSettings();
    showToast("QR image uploaded.");
  };
  reader.onerror = () => showToast("Unable to read this image.");
  reader.readAsDataURL(file);
});

document.getElementById("remove-qr").addEventListener("click", () => {
  if (!confirm("Remove the saved QR payment image?")) return;
  qrImage = "";
  saveAll();
  renderSettings();
  document.getElementById("qr-upload").value = "";
  showToast("QR image removed.");
});

/* CSV REPORT EXPORT */

function exportCSV() {
  const rows = [
    ["Vehicle Type", "Number Plate", "Slot", "Check-in", "Check-out", "Status"],
    ...vehicles.map(v => [
      v.type,
      v.registration,
      slotName(v.slotId),
      dateTime(v.checkIn),
      dateTime(v.checkOut),
      v.status
    ])
  ];

  const csv = rows.map(row => row.map(value => {
    const text = String(value ?? "").replace(/"/g, '""');
    return `"${text}"`;
  }).join(",")).join("\r\n");

  downloadFile(csv, "hamro-parking-vehicles.csv", "text/csv;charset=utf-8");
}

function downloadFile(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

document.getElementById("export-report").addEventListener("click", exportCSV);

/* EVENT LISTENERS */

document.querySelectorAll(".nav-link").forEach(button => {
  button.addEventListener("click", () => navigate(button.dataset.page));
});

document.getElementById("vehicle-type").addEventListener("change", updateCustomVehicleField);
document.getElementById("scan-plate").addEventListener("click", startPlateScan);
document.getElementById("stop-plate-scan").addEventListener("click", stopPlateScan);

document.querySelectorAll("[data-goto]").forEach(button => {
  button.addEventListener("click", event => {
    event.preventDefault();
    navigate(button.dataset.goto);
  });
});

document.getElementById("open-add-slot").addEventListener("click", () => {
  document.getElementById("slot-form").reset();
  openModal("slot-modal");
  document.getElementById("new-slot-name").focus();
});

document.getElementById("slot-form").addEventListener("submit", event => {
  event.preventDefault();
  addSlot(document.getElementById("new-slot-name").value);
});

document.getElementById("slots-grid").addEventListener("click", event => {
  const removeButton = event.target.closest("[data-remove-slot]");
  if (removeButton) {
    removeSlot(removeButton.dataset.removeSlot);
    return;
  }

  const slotButton = event.target.closest("[data-slot-action]");
  if (slotButton) startCheckin(slotButton.dataset.slotAction);
});

document.getElementById("vehicles-table").addEventListener("click", event => {
  const button = event.target.closest("[data-checkout]");
  if (button) startCheckout(button.dataset.checkout);
});

document.getElementById("slot-search").addEventListener("input", renderSlots);
document.getElementById("slot-filter").addEventListener("change", renderSlots);
document.getElementById("vehicle-search").addEventListener("input", renderVehicles);
document.getElementById("vehicle-filter").addEventListener("change", renderVehicles);

document.querySelectorAll('input[name="payment-method"]').forEach(input => {
  input.addEventListener("change", updateCheckoutPayment);
});

document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => closeModal(button.dataset.close));
});

document.querySelectorAll(".modal-backdrop").forEach(backdrop => {
  backdrop.addEventListener("click", event => {
    if (event.target === backdrop) closeModal(backdrop.id);
  });
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    document.querySelectorAll(".modal-backdrop.open").forEach(modal => {
      closeModal(modal.id);
    });
  }
});

/* INITIAL LOAD */

document.title = `${facilityName} | Parking Management`;
document.getElementById("today-date").textContent = new Date().toLocaleDateString("en-NP", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric"
});

renderAll();
