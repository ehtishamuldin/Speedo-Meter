// Enhanced background script with pause/resume and history tracking

const TEST_URL = 'https://www.google.com/images/branding/googlelogo/1x/googlelogo_color_272x92dp.png';
const TEST_INTERVAL = 3000; // 3 seconds
const FILE_SIZE = 13504; // approximate size in bytes
const MAX_HISTORY = 60; // Keep last 60 measurements (~3 minutes)

let isMonitoring = false;
let isPaused = false;
let currentSpeed = 'Measuring...';
let currentSpeedKbps = 0;
let testInProgress = false;
let speedHistory = [];

// Start monitoring on install
chrome.runtime.onInstalled.addListener(() => {
  console.log('Speed Monitor installed');
  loadState();
});

// Start monitoring on startup
chrome.runtime.onStartup.addListener(() => {
  console.log('Speed Monitor started');
  loadState();
});

async function loadState() {
  const result = await chrome.storage.local.get(['isPaused', 'speedHistory']);
  isPaused = result.isPaused || false;
  speedHistory = result.speedHistory || [];
  
  if (!isPaused) {
    startMonitoring();
  }
}

function startMonitoring() {
  if (isMonitoring) return;
  isMonitoring = true;
  
  // Create alarm for periodic checks
  chrome.alarms.create('speedCheck', { periodInMinutes: 0.05 }); // ~3 seconds
  
  // Run initial check immediately
  measureSpeed();
}

function stopMonitoring() {
  isMonitoring = false;
  chrome.alarms.clear('speedCheck');
}

// Listen for alarm
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'speedCheck' && !isPaused) {
    measureSpeed();
  }
});

// Listen for requests from content scripts and popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'GET_CURRENT_SPEED') {
    sendResponse({ 
      speed: currentSpeed,
      speedKbps: currentSpeedKbps,
      isPaused: isPaused
    });
    return true;
  }
  
  if (message.type === 'GET_HISTORY') {
    sendResponse({ history: speedHistory });
    return true;
  }
  
  if (message.type === 'TOGGLE_PAUSE') {
    isPaused = !isPaused;
    chrome.storage.local.set({ isPaused: isPaused });
    
    if (isPaused) {
      stopMonitoring();
      currentSpeed = 'Paused';
      broadcastSpeed('Paused', 0);
    } else {
      startMonitoring();
    }
    
    sendResponse({ isPaused: isPaused });
    return true;
  }
  
  if (message.type === 'CLEAR_HISTORY') {
    speedHistory = [];
    chrome.storage.local.set({ speedHistory: [] });
    sendResponse({ success: true });
    return true;
  }
});

async function measureSpeed() {
  if (testInProgress || isPaused) return;
  testInProgress = true;
  
  try {
    const startTime = performance.now();
    
    // Add random parameter to prevent caching
    const url = `${TEST_URL}?t=${Date.now()}&r=${Math.random()}`;
    
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache'
      }
    });
    
    if (!response.ok) {
      throw new Error('Network response was not ok');
    }
    
    await response.blob();
    const endTime = performance.now();
    
    const duration = (endTime - startTime) / 1000; // in seconds
    const bitsLoaded = FILE_SIZE * 8;
    const speedBps = bitsLoaded / duration;
    const speedKbps = speedBps / 1024;
    const speedMbps = speedKbps / 1024;
    
    let displaySpeed;
    if (speedMbps >= 1) {
      displaySpeed = `${speedMbps.toFixed(2)} Mbps`;
    } else {
      displaySpeed = `${speedKbps.toFixed(0)} Kbps`;
    }
    
    currentSpeed = displaySpeed;
    currentSpeedKbps = speedKbps;
    
    // Add to history
    const timestamp = Date.now();
    speedHistory.push({ time: timestamp, speed: speedKbps });
    
    // Keep only last MAX_HISTORY measurements
    if (speedHistory.length > MAX_HISTORY) {
      speedHistory = speedHistory.slice(-MAX_HISTORY);
    }
    
    // Save history
    chrome.storage.local.set({ speedHistory: speedHistory });
    
    // Send to all tabs immediately
    broadcastSpeed(displaySpeed, speedKbps);
    
  } catch (error) {
    console.error('Speed test failed:', error);
    currentSpeed = 'N/A';
    currentSpeedKbps = 0;
    broadcastSpeed('N/A', 0);
  } finally {
    testInProgress = false;
  }
}

async function broadcastSpeed(speed, speedKbps) {
  try {
    const tabs = await chrome.tabs.query({});
    
    for (const tab of tabs) {
      try {
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, {
            type: 'SPEED_UPDATE',
            speed: speed,
            speedKbps: speedKbps
          }).catch(() => {});
        }
      } catch (err) {
        // Continue to next tab
      }
    }
  } catch (error) {
    console.error('Error broadcasting speed:', error);
  }
}

// Ensure monitoring starts even if events missed
setTimeout(() => {
  if (!isMonitoring && !isPaused) {
    startMonitoring();
  }
}, 1000);