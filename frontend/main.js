import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const API_BASE = "";

const totalCountEl = document.getElementById("totalCount");
const suspiciousCountEl = document.getElementById("suspiciousCount");
const normalCountEl = document.getElementById("normalCount");
const visibleCountEl = document.getElementById("visibleCount");
const topLocationsEl = document.getElementById("topLocations");

const pauseBtn = document.getElementById("pauseBtn");
const rotationBtn = document.getElementById("rotationBtn");
const suspiciousOnlyInput = document.getElementById("suspiciousOnly");
const trailSecondsInput = document.getElementById("trailSeconds");
const trailValueEl = document.getElementById("trailValue");

let streamPaused = false;
let autoRotate = true;
let suspiciousOnly = false;
let trailSeconds = Number(trailSecondsInput.value);
let lastSeenId = 0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07111f);

const container = document.getElementById("globeContainer");
const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 1000);
camera.position.set(0, 0, 3.2);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(container.clientWidth, container.clientHeight);
container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false;
controls.minDistance = 1.8;
controls.maxDistance = 8;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.8;

const ambientLight = new THREE.AmbientLight(0xffffff, 0.45);
const pointLight = new THREE.PointLight(0xffffff, 1.1);
pointLight.position.set(5, 3, 4);
scene.add(ambientLight, pointLight);

const globeGroup = new THREE.Group();
scene.add(globeGroup);

const textureLoader = new THREE.TextureLoader();
const earthTexture = textureLoader.load("https://threejs.org/examples/textures/land_ocean_ice_cloud_2048.jpg");

const earth = new THREE.Mesh(
  new THREE.SphereGeometry(1, 64, 64),
  new THREE.MeshPhongMaterial({ map: earthTexture, shininess: 8 })
);
globeGroup.add(earth);

const atmosphere = new THREE.Mesh(
  new THREE.SphereGeometry(1.02, 64, 64),
  new THREE.MeshBasicMaterial({
    color: 0x4da6ff,
    transparent: true,
    opacity: 0.12,
    side: THREE.BackSide,
  })
);
globeGroup.add(atmosphere);

const packetsGroup = new THREE.Group();
globeGroup.add(packetsGroup);

const activePoints = [];

function latLonToVector3(lat, lon, radius = 1.02) {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 180) * Math.PI) / 180;
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

function addPacketPoint(packet) {
  if (suspiciousOnly && packet.suspicious !== 1) {
    return;
  }

  const color = packet.suspicious === 1 ? 0xff4747 : 0x4dc9ff;
  const geometry = new THREE.SphereGeometry(packet.suspicious === 1 ? 0.016 : 0.011, 10, 10);
  const material = new THREE.MeshBasicMaterial({ color });
  const mesh = new THREE.Mesh(geometry, material);

  mesh.position.copy(latLonToVector3(packet.latitude, packet.longitude));
  packetsGroup.add(mesh);
  activePoints.push({ mesh, createdAt: performance.now() });
}

function pruneOldPoints() {
  const cutoff = performance.now() - trailSeconds * 1000;
  for (let i = activePoints.length - 1; i >= 0; i -= 1) {
    const point = activePoints[i];
    if (point.createdAt < cutoff) {
      packetsGroup.remove(point.mesh);
      point.mesh.geometry.dispose();
      point.mesh.material.dispose();
      activePoints.splice(i, 1);
    }
  }
  visibleCountEl.textContent = String(activePoints.length);
}

function clearPoints() {
  while (activePoints.length > 0) {
    const point = activePoints.pop();
    packetsGroup.remove(point.mesh);
    point.mesh.geometry.dispose();
    point.mesh.material.dispose();
  }
  visibleCountEl.textContent = "0";
}

async function fetchEvents() {
  if (streamPaused) {
    return;
  }
  const response = await fetch(`${API_BASE}/api/events?since_id=${lastSeenId}&limit=500`);
  if (!response.ok) {
    throw new Error(`Event fetch failed with status ${response.status}`);
  }
  const data = await response.json();
  for (const packet of data.events) {
    addPacketPoint(packet);
  }
  lastSeenId = data.latest_id ?? lastSeenId;
}

async function fetchStats() {
  const response = await fetch(`${API_BASE}/api/stats`);
  if (!response.ok) {
    throw new Error(`Stats fetch failed with status ${response.status}`);
  }
  const stats = await response.json();
  totalCountEl.textContent = String(stats.total_events);
  suspiciousCountEl.textContent = String(stats.suspicious_total);
  normalCountEl.textContent = String(stats.normal_total);

  topLocationsEl.innerHTML = "";
  for (const entry of stats.top_locations) {
    const li = document.createElement("li");
    li.textContent = `${entry.location} - ${entry.count}`;
    topLocationsEl.appendChild(li);
  }
}

async function tickApi() {
  try {
    await Promise.all([fetchEvents(), fetchStats()]);
  } catch (error) {
    console.error(error);
  }
}

pauseBtn.addEventListener("click", () => {
  streamPaused = !streamPaused;
  pauseBtn.textContent = streamPaused ? "Resume stream" : "Pause stream";
});

rotationBtn.addEventListener("click", () => {
  autoRotate = !autoRotate;
  controls.autoRotate = autoRotate;
  rotationBtn.textContent = autoRotate ? "Stop rotation" : "Start rotation";
});

suspiciousOnlyInput.addEventListener("change", () => {
  suspiciousOnly = suspiciousOnlyInput.checked;
  clearPoints();
});

trailSecondsInput.addEventListener("input", () => {
  trailSeconds = Number(trailSecondsInput.value);
  trailValueEl.textContent = `${trailSeconds}s`;
});

window.addEventListener("resize", () => {
  camera.aspect = container.clientWidth / container.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(container.clientWidth, container.clientHeight);
});

function animate() {
  requestAnimationFrame(animate);
  pruneOldPoints();
  controls.update();
  renderer.render(scene, camera);
}

setInterval(tickApi, 1000);
tickApi();
animate();
