const CHUNK_SIZE = 100000; // Maximum characters per localStorage row for image data

let map;
let currentPositionMarker = null;
let activeTrail = null; // Holds the currently active trail data
let activeTrailPolyline = null;
let trails = []; // Array of stored trails loaded from localStorage
let currentLat = 0,
  currentLng = 0;

// Use window load event to ensure all deferred scripts (including Leaflet) are loaded before init
window.addEventListener("load", init);

function init() {
  if (typeof L === "undefined") {
    console.error("Leaflet library not loaded.");
    alert("Error: Leaflet library is not loaded. Please check your connection.");
    return;
  }

  // Initialize the map centered with a default view
  map = L.map("map").setView([0, 0], 2);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: " OpenStreetMap contributors",
  }).addTo(map);

  // Set up control event listeners
  document
    .getElementById("newTrailButton")
    .addEventListener("click", createNewTrail);
  document
    .getElementById("takeImageButton")
    .addEventListener("click", takeImage);
  document.getElementById("modalClose").addEventListener("click", closeModal);

  // Load stored trails and render them
  loadTrails();

  // Begin watching the user's geolocation (requires HTTPS)
  if (navigator.geolocation) {
    navigator.geolocation.watchPosition(
      onPositionUpdate,
      onPositionError,
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 5000 }
    );
  } else {
    alert("Geolocation is not supported by your browser.");
  }
}

function onPositionUpdate(position) {
  currentLat = position.coords.latitude;
  currentLng = position.coords.longitude;
  const latlng = [currentLat, currentLng];

  // Update or create the current position marker
  if (!currentPositionMarker) {
    currentPositionMarker = L.marker(latlng).addTo(map);
  } else {
    currentPositionMarker.setLatLng(latlng);
  }

  // Optionally center the map on the current position with a comfy zoom level
  map.setView(latlng, 16);

  // If there's an active trail, add this new point
  if (activeTrail) {
    activeTrail.positions.push({
      lat: currentLat,
      lng: currentLng,
      timestamp: Date.now(),
    });
    if (!activeTrailPolyline) {
      activeTrailPolyline = L.polyline([latlng], {
        color: activeTrail.color,
        dashArray: "5,5", // dashed style for the in-progress trail
      }).addTo(map);
    } else {
      activeTrailPolyline.addLatLng(latlng);
    }
  }
}

function onPositionError(error) {
  console.error("Geolocation error:", error.message);
}

// Called when the user clicks "New Trail"
function createNewTrail() {
  // If an active trail exists and has recorded positions, save it before starting a new one.
  if (activeTrail && activeTrail.positions.length > 0) {
    trails.push(activeTrail);
    saveTrails();
    // Change the current trail's polyline style to solid as it is now complete.
    if (activeTrailPolyline) activeTrailPolyline.setStyle({ dashArray: null });
  }
  // Start a new trail
  activeTrail = {
    id: "trail_" + Date.now(),
    positions: [],
    images: [],
    color: getRandomColor(),
  };
  activeTrailPolyline = null;
  alert("New trail started!");
}

// Handle "Take Image" button click.
function takeImage() {
  if (!activeTrail) {
    alert("Please start a new trail first!");
    return;
  }
  if (currentLat === 0 && currentLng === 0) {
    alert("No valid geolocation detected yet.");
    return;
  }
  // Create an invisible file input to trigger camera (or file picker) capture
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "image/*";
  fileInput.capture = "environment"; // Use back camera on supported devices
  fileInput.style.display = "none";

  fileInput.addEventListener("change", (event) => {
    if (event.target.files && event.target.files[0]) {
      const file = event.target.files[0];
      const reader = new FileReader();
      reader.onload = function (e) {
        // e.target.result is a data URL; remove the prefix to get the pure base64 string.
        const base64 = e.target.result.split(",")[1];
        // Split the base64 string into chunks if needed.
        const chunkCount = Math.ceil(base64.length / CHUNK_SIZE);
        const imageId = "img_" + Date.now();
        for (let i = 0; i < chunkCount; i++) {
          const chunk = base64.substring(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
          localStorage.setItem(
            activeTrail.id + "_" + imageId + "_chunk_" + i,
            chunk
          );
        }
        // Save image metadata inside the active trail.
        const imageMetadata = {
          id: imageId,
          lat: currentLat,
          lng: currentLng,
          timestamp: Date.now(),
          chunkCount: chunkCount,
        };
        activeTrail.images.push(imageMetadata);
        addImageMarker(activeTrail.id, imageMetadata);
        alert("Image added to the active trail.");
      };
      reader.readAsDataURL(file);
    }
    document.body.removeChild(fileInput);
  });
  document.body.appendChild(fileInput);
  fileInput.click();
}

// Add a marker with an image icon to the map, bound to a click that opens the modal.
function addImageMarker(trailId, imageMetadata) {
  const marker = L.marker([imageMetadata.lat, imageMetadata.lng], {
    icon: imageIcon(),
  }).addTo(map);
  marker.on("click", function () {
    showImage(trailId, imageMetadata.id, imageMetadata.chunkCount);
  });
}

// Create a simple inline SVG icon for image markers.
function imageIcon() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32">
    <rect x="4" y="4" width="24" height="24" rx="4" ry="4" fill="#fff" stroke="#000" stroke-width="2"/>
    <circle cx="12" cy="12" r="3" fill="#000"/>
    <polyline points="4,28 12,16 20,24 28,12" fill="none" stroke="#000" stroke-width="2"/>
  </svg>`;
  return L.divIcon({
    html: svg,
    className: "",
  });
}

// Reassemble the image from its base64 chunks in localStorage and show it in the modal.
function showImage(trailId, imageId, chunkCount) {
  let base64 = "";
  for (let i = 0; i < chunkCount; i++) {
    const chunk = localStorage.getItem(trailId + "_" + imageId + "_chunk_" + i);
    if (chunk === null) {
      console.error("Missing chunk", i);
      continue;
    }
    base64 += chunk;
  }
  // Assuming JPEG; in a robust solution you might store the MIME type.
  const dataUrl = "data:image/jpeg;base64," + base64;
  const modal = document.getElementById("imageModal");
  const modalImg = document.getElementById("modalImage");
  modalImg.src = dataUrl;
  modal.style.display = "block";
}

// Hide the modal when the close button is clicked.
function closeModal() {
  document.getElementById("imageModal").style.display = "none";
}

// Load trails from localStorage and render their polylines and image markers.
function loadTrails() {
  const storedTrails = localStorage.getItem("trails");
  if (storedTrails) {
    trails = JSON.parse(storedTrails);
    trails.forEach((trail) => {
      // Draw trail polyline if there are positions available.
      if (trail.positions.length > 0) {
        L.polyline(
          trail.positions.map((p) => [p.lat, p.lng]),
          { color: trail.color }
        ).addTo(map);
      }
      if (trail.images && trail.images.length > 0) {
        trail.images.forEach((img) => {
          addImageMarker(trail.id, img);
        });
      }
    });
  }
}

// Save the trails array to localStorage.
function saveTrails() {
  localStorage.setItem("trails", JSON.stringify(trails));
}

// Utility: Generate a random hex color.
function getRandomColor() {
  const letters = "0123456789ABCDEF";
  let color = "#";
  for (let i = 0; i < 6; i++) {
    color += letters[Math.floor(Math.random() * 16)];
  }
  return color;
}