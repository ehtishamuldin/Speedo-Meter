// Enhanced popup script with chart and controls

let chart = null;
let isPaused = false;
let currentTheme = 'dark';
let useKbps = false;

// Initialize
document.addEventListener('DOMContentLoaded', init);

async function init() {
  // Load preferences
  const result = await chrome.storage.local.get(['theme', 'useKbps', 'isPaused']);
  currentTheme = result.theme || 'dark';
  useKbps = result.useKbps || false;
  isPaused = result.isPaused || false;
  
  // Set active theme
  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.theme === currentTheme);
  });
  
  // Update pause button
  updatePauseButton(isPaused);
  
  // Get current speed
  chrome.runtime.sendMessage({ type: 'GET_CURRENT_SPEED' }, (response) => {
    if (response && response.speed) {
      updateSpeed(response.speed, response.speedKbps);
    }
    if (response && response.isPaused !== undefined) {
      isPaused = response.isPaused;
      updatePauseButton(isPaused);
    }
  });
  
  // Get history and draw chart
  chrome.runtime.sendMessage({ type: 'GET_HISTORY' }, (response) => {
    if (response && response.history) {
      drawChart(response.history);
      updateHistoryCount(response.history.length);
    }
  });
  
  // Set up event listeners
  setupEventListeners();
}

function setupEventListeners() {
  // Pause button
  document.getElementById('pauseBtn').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'TOGGLE_PAUSE' }, (response) => {
      if (response) {
        isPaused = response.isPaused;
        updatePauseButton(isPaused);
      }
    });
  });
  
  // Unit toggle button
  document.getElementById('unitBtn').addEventListener('click', () => {
    useKbps = !useKbps;
    chrome.storage.local.set({ useKbps: useKbps });
    
    // Log for debugging
    console.log(`Popup unit toggled to: ${useKbps ? 'Kbps' : 'Mbps'}`);
    
    // Update current display immediately
    chrome.runtime.sendMessage({ type: 'GET_CURRENT_SPEED' }, (response) => {
      if (response && response.speedKbps) {
        updateSpeed(response.speed, response.speedKbps);
      }
    });
    
    // Also notify content scripts to update their display
    chrome.tabs.query({}, (tabs) => {
      tabs.forEach(tab => {
        chrome.tabs.sendMessage(tab.id, {
          type: 'UNIT_TOGGLE',
          useKbps: useKbps
        }).catch(() => {});
      });
    });
  });
  
  // Theme buttons
  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const theme = btn.dataset.theme;
      setTheme(theme);
    });
  });
  
  // Clear history button
  document.getElementById('clearBtn').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'CLEAR_HISTORY' }, () => {
      drawChart([]);
      updateHistoryCount(0);
    });
  });
}

function updatePauseButton(paused) {
  const btn = document.getElementById('pauseBtn');
  const status = document.getElementById('status');
  
  if (paused) {
    btn.innerHTML = '▶ Resume';
    btn.classList.add('active');
    status.textContent = 'Paused';
  } else {
    btn.innerHTML = '⏸ Pause';
    btn.classList.remove('active');
    status.textContent = 'Active';
  }
}

function updateSpeed(speed, speedKbps) {
  let displaySpeed = speed;
  
  // Format based on user preference if we have kbps value
  if (speedKbps && speedKbps > 0) {
    const mbps = speedKbps / 1024;
    
    if (useKbps) {
      // User wants Kbps - always show in Kbps
      displaySpeed = `${Math.round(speedKbps)} Kbps`;
    } else {
      // User wants Mbps - convert if >= 1 Mbps
      if (mbps >= 1) {
        displaySpeed = `${mbps.toFixed(2)} Mbps`;
      } else {
        // Less than 1 Mbps, still show in Kbps
        displaySpeed = `${Math.round(speedKbps)} Kbps`;
      }
    }
  }
  
  document.getElementById('speed').textContent = displaySpeed;
}

function updateHistoryCount(count) {
  document.getElementById('historyCount').textContent = count;
}

function setTheme(theme) {
  currentTheme = theme;
  chrome.storage.local.set({ theme: theme });
  
  // Update active state
  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.theme === theme);
  });
  
  // Notify content scripts
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach(tab => {
      chrome.tabs.sendMessage(tab.id, {
        type: 'THEME_CHANGE',
        theme: theme
      }).catch(() => {});
    });
  });
}

function drawChart(history) {
  const canvas = document.getElementById('speedChart');
  const ctx = canvas.getContext('2d');
  
  // Set canvas size
  canvas.width = canvas.offsetWidth;
  canvas.height = canvas.offsetHeight;
  
  // Clear canvas
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  
  if (history.length < 2) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Not enough data', canvas.width / 2, canvas.height / 2);
    return;
  }
  
  // Find max speed for scaling
  const speeds = history.map(h => h.speed);
  const maxSpeed = Math.max(...speeds, 1);
  const minSpeed = Math.min(...speeds);
  const range = maxSpeed - minSpeed || 1;
  
  // Draw grid lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = (canvas.height / 4) * i;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }
  
  // Draw line
  ctx.strokeStyle = '#00ff88';
  ctx.lineWidth = 2;
  ctx.beginPath();
  
  history.forEach((point, i) => {
    const x = (i / (history.length - 1)) * canvas.width;
    const normalizedSpeed = (point.speed - minSpeed) / range;
    const y = canvas.height - (normalizedSpeed * canvas.height * 0.9) - (canvas.height * 0.05);
    
    if (i === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  });
  
  ctx.stroke();
  
  // Draw gradient fill
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, 'rgba(0, 255, 136, 0.3)');
  gradient.addColorStop(1, 'rgba(0, 255, 136, 0.05)');
  
  ctx.fillStyle = gradient;
  ctx.lineTo(canvas.width, canvas.height);
  ctx.lineTo(0, canvas.height);
  ctx.closePath();
  ctx.fill();
  
  // Draw max/min labels
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.font = '9px sans-serif';
  ctx.textAlign = 'left';
  
  const maxMbps = maxSpeed / 1024;
  const minMbps = minSpeed / 1024;
  
  ctx.fillText(maxMbps >= 1 ? `${maxMbps.toFixed(1)} Mbps` : `${maxSpeed.toFixed(0)} Kbps`, 4, 10);
  ctx.fillText(minMbps >= 1 ? `${minMbps.toFixed(1)} Mbps` : `${minSpeed.toFixed(0)} Kbps`, 4, canvas.height - 4);
}

// Listen for updates
chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'SPEED_UPDATE') {
    updateSpeed(message.speed, message.speedKbps);
    
    // Refresh chart
    chrome.runtime.sendMessage({ type: 'GET_HISTORY' }, (response) => {
      if (response && response.history) {
        drawChart(response.history);
        updateHistoryCount(response.history.length);
      }
    });
  }
});