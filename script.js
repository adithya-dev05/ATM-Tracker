
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
  getDatabase,
  ref,
  set,
  push,
  onValue,
  get
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

// Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyAZetgNDBKmApcsglYKNr3vqAVux3ZslCU",
  authDomain: "atm-tracker-b4b2b.firebaseapp.com",
  databaseURL: "https://atm-tracker-b4b2b-default-rtdb.firebaseio.com",
  projectId: "atm-tracker-b4b2b",
  storageBucket: "atm-tracker-b4b2b.firebasestorage.app",
  messagingSenderId: "248916934119",
  appId: "1:248916934119:web:a76ac03f7313e8f021d142",
  measurementId: "G-68KF873VEZ"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const usersRef = ref(db, "users");
const atmsRef = ref(db, "atms");

const $ = (id) => document.getElementById(id);

let isRegisterMode = false;
let currentUser = null;
let isAdmin = false;
let allAtms = {};
let markers = {};
let userMarker = null;

// Routing variables
let currentLocation = null;
let routingControl = null;

// Initialize map
const map = L.map("map").setView([13.0358, 80.1572], 11);

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);

// Helper functions
function safeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

function setMessage(id, message, isError = true) {
  const el = $(id);
  el.textContent = message;
  el.style.color = isError ? "#b45309" : "#16865b";
}

function validCoordinates(lat, lng) {
  return Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 &&
    lng >= -180 && lng <= 180;
}

// ATM popup
function popupHtml(atm) {
  return `
    <div class="popup-title">${safeText(atm.name)}</div>
    <div class="popup-bank">${safeText(atm.bank)}</div>
    <div class="popup-address">${safeText(atm.address)}</div>
    <div>${atm.status === "active" ? "Active" : "Temporarily closed"}</div>
  `;
}

// Clear ATM markers
function clearAtmMarkers() {
  Object.values(markers).forEach(marker => {
    map.removeLayer(marker);
  });

  markers = {};
}

// Render ATM locations
function renderAtms() {

  // IMPORTANT: Hide all ATMs when logged out
  if (!currentUser) {

    clearAtmMarkers();

    // Remove previous route
    if (routingControl) {
      map.removeControl(routingControl);
      routingControl = null;
    }

    $("atm-list").innerHTML = `
      <div class="empty-state">
        Please log in to view ATM locations.
      </div>
    `;

    $("atm-count").textContent = "Login required";

    return;
  }

  // Remove old ATM markers before rendering
  clearAtmMarkers();

  const query = $("search").value.trim().toLowerCase();

  const entries = Object.entries(allAtms)
    .filter(([id, atm]) => {

      const searchable = `
        ${atm.name || ""}
        ${atm.bank || ""}
        ${atm.address || ""}
      `.toLowerCase();

      return searchable.includes(query) &&
        validCoordinates(
          Number(atm.latitude),
          Number(atm.longitude)
        );

    })
    .sort((a, b) =>
      (a[1].name || "").localeCompare(b[1].name || "")
    );

  $("atm-count").textContent =
    `${entries.length} ATM${entries.length === 1 ? "" : "s"} found`;

  $("atm-list").innerHTML = "";

  if (!entries.length) {
    $("atm-list").innerHTML = `
      <div class="empty-state">
        No matching ATMs found.
      </div>
    `;
  }

  entries.forEach(([id, atm]) => {

    const latitude = Number(atm.latitude);
    const longitude = Number(atm.longitude);

    // Add ATM marker
    const marker = L.marker([latitude, longitude]).addTo(map);

    marker.bindPopup(popupHtml(atm));

    markers[id] = marker;

    // Create ATM card
    const card = document.createElement("article");

    card.className = "atm-card";

    card.innerHTML = `
      <div class="atm-card-top">
        <div>
          <h3>${safeText(atm.name || "ATM")}</h3>

          <p class="bank-name">
            ${safeText(atm.bank || "Bank not specified")}
          </p>
        </div>

        <span class="status ${atm.status === "active" ? "" : "closed"}">
          ${atm.status === "active" ? "Active" : "Closed"}
        </span>
      </div>

      <p style="margin-top:6px">
        ${safeText(atm.address || "Address not provided")}
      </p>

      <button
        type="button"
        class="button button-primary directions-btn"
        style="margin-top:10px"
      >
        Get Directions →
      </button>
    `;

    // Click card to show ATM on map
    card.addEventListener("click", () => {

      map.setView([latitude, longitude], 16);

      marker.openPopup();

      document.querySelectorAll(".atm-card").forEach(c => {
        c.classList.remove("selected");
      });

      card.classList.add("selected");

    });

    // Get directions button
    card.querySelector(".directions-btn")
      .addEventListener("click", (event) => {

        event.stopPropagation();

        getDirections(atm);

      });

    $("atm-list").appendChild(card);

  });

}

// Get directions to selected ATM
function getDirections(atm) {

  if (!currentUser) {
    alert("Please log in first.");
    return;
  }

  if (!currentLocation) {
    alert("Please click My location first.");
    return;
  }

  if (!window.L.Routing) {
    alert("Routing library not loaded. Check your index.html.");
    return;
  }

  const latitude = Number(atm.latitude);
  const longitude = Number(atm.longitude);

  if (!validCoordinates(latitude, longitude)) {
    alert("Invalid ATM coordinates.");
    return;
  }

  // Remove previous route
  if (routingControl) {
    map.removeControl(routingControl);
    routingControl = null;
  }

  const origin = L.latLng(
    currentLocation.lat,
    currentLocation.lng
  );

  const destination = L.latLng(
    latitude,
    longitude
  );

  // Create route
  routingControl = L.Routing.control({

    waypoints: [
      origin,
      destination
    ],

    router: L.Routing.osrmv1({
      serviceUrl: "https://router.project-osrm.org/route/v1"
    }),

    show: true,
    addWaypoints: false,
    draggableWaypoints: false,
    fitSelectedRoutes: true,

    lineOptions: {
      styles: [{
        color: "#16865b",
        opacity: 0.9,
        weight: 6
      }]
    },

    createMarker: function () {
      return null;
    }

  }).addTo(map);

}

// Firebase ATM listener
onValue(atmsRef, snapshot => {

  allAtms = snapshot.val() || {};

  // Render only if logged in
  renderAtms();

}, error => {

  $("atm-count").textContent = "Database unavailable";

  if (currentUser) {
    $("atm-list").innerHTML = `
      <div class="empty-state">
        ${safeText(error.message)}
      </div>
    `;
  }

});

// Search ATMs
$("search").addEventListener("input", renderAtms);

// Switch between login and registration
$("switch-auth").addEventListener("click", () => {

  isRegisterMode = !isRegisterMode;

  $("auth-title").textContent =
    isRegisterMode ? "Create your account" : "Welcome back";

  $("auth-submit").textContent =
    isRegisterMode ? "Create account" : "Log in";

  $("switch-copy").textContent =
    isRegisterMode ? "Already registered?" : "New here?";

  $("switch-auth").textContent =
    isRegisterMode ? "Log in" : "Create an account";

  $("name").classList.toggle("hidden", !isRegisterMode);

  $("name-label").classList.toggle("hidden", !isRegisterMode);

  $("name").required = isRegisterMode;

  $("password").autocomplete =
    isRegisterMode ? "new-password" : "current-password";

  setMessage("auth-message", "");

});

// Login and registration
$("auth-form").addEventListener("submit", async (event) => {

  event.preventDefault();

  const email = $("email").value.trim();
  const password = $("password").value;

  $("auth-submit").disabled = true;

  try {

    if (isRegisterMode) {

      const name = $("name").value.trim();

      const credential =
        await createUserWithEmailAndPassword(auth, email, password);

      await set(ref(db, `users/${credential.user.uid}`), {
        name,
        email,
        role: "user",
        createdAt: Date.now()
      });

      setMessage(
        "auth-message",
        "Account created successfully.",
        false
      );

    } else {

      await signInWithEmailAndPassword(auth, email, password);

      setMessage(
        "auth-message",
        "Logged in successfully.",
        false
      );

    }

  } catch (error) {

    setMessage("auth-message", friendlyAuthError(error));

  } finally {

    $("auth-submit").disabled = false;

  }

});

// Authentication errors
function friendlyAuthError(error) {

  const messages = {

    "auth/email-already-in-use":
      "This email is already registered.",

    "auth/invalid-email":
      "Enter a valid email address.",

    "auth/weak-password":
      "Use a password with at least 6 characters.",

    "auth/invalid-credential":
      "Email or password is incorrect.",

    "auth/network-request-failed":
      "Network error. Check your internet connection."

  };

  return messages[error.code] || error.message;

}

// Authentication state
onAuthStateChanged(auth, async user => {

  currentUser = user;
  isAdmin = false;

  if (user) {

    $("account-label").textContent = user.email;

    $("logout-btn").classList.remove("hidden");

    $("auth-panel").classList.add("hidden");

    try {

      const profile = await get(ref(db, `users/${user.uid}`));

      isAdmin =
        profile.exists() && profile.val().role === "admin";

      $("admin-panel").classList.toggle("hidden", !isAdmin);

    } catch (error) {

      $("admin-panel").classList.add("hidden");

      console.error("Could not read user profile:", error);

    }

  } else {

    $("account-label").textContent = "Not signed in";

    $("logout-btn").classList.add("hidden");

    $("auth-panel").classList.remove("hidden");

    $("admin-panel").classList.add("hidden");

    // Clear ATM markers and route on logout
    clearAtmMarkers();

    if (routingControl) {
      map.removeControl(routingControl);
      routingControl = null;
    }

  }

  // Update ATM display after login or logout
  renderAtms();

});

// Logout
$("logout-btn").addEventListener("click", async () => {

  try {

    await signOut(auth);

  } catch (error) {

    alert(error.message);

  }

});

// Admin: Add ATM
$("atm-form").addEventListener("submit", async event => {

  event.preventDefault();

  if (!currentUser || !isAdmin) {

    setMessage(
      "atm-message",
      "Only an admin can add ATM locations."
    );

    return;

  }

  const latitude = Number($("latitude").value);
  const longitude = Number($("longitude").value);

  if (!validCoordinates(latitude, longitude)) {

    setMessage(
      "atm-message",
      "Enter valid latitude and longitude values."
    );

    return;

  }

  const newAtmRef = push(atmsRef);

  try {

    await set(newAtmRef, {

      name: $("atm-name").value.trim(),

      bank: $("bank").value.trim(),

      address: $("address").value.trim(),

      latitude,
      longitude,

      status: $("status").value,

      createdAt: Date.now(),

      createdBy: currentUser.uid

    });

    $("atm-form").reset();

    setMessage(
      "atm-message",
      "ATM saved successfully.",
      false
    );

    map.setView([latitude, longitude], 15);

  } catch (error) {

    setMessage("atm-message", error.message);

  }

});

// Right-click map to fill coordinates
map.on("contextmenu", event => {

  $("latitude").value = event.latlng.lat.toFixed(6);

  $("longitude").value = event.latlng.lng.toFixed(6);

  if (isAdmin) {
    $("atm-name").focus();
  }

});

// Detect current user location
$("locate-btn").addEventListener("click", () => {

  if (!navigator.geolocation) {

    alert("Location is not supported by this browser.");

    return;

  }

  navigator.geolocation.getCurrentPosition(position => {

    const latitude = position.coords.latitude;
    const longitude = position.coords.longitude;

    // Save current location for routing
    currentLocation = {
      lat: latitude,
      lng: longitude
    };

    map.setView([latitude, longitude], 16);

    // Remove previous user marker
    if (userMarker) {
      map.removeLayer(userMarker);
    }

    // Add current location marker
    userMarker = L.circleMarker(
      [latitude, longitude],
      {
        radius: 8,
        color: "#fff",
        weight: 3,
        fillColor: "#3978d5",
        fillOpacity: 1
      }
    ).addTo(map);

    userMarker
      .bindPopup("Your actual current location")
      .openPopup();

  }, error => {

    alert(`Could not get your location: ${error.message}`);

  }, {

    enableHighAccuracy: true,
    timeout: 20000,
    maximumAge: 0

  });

});
