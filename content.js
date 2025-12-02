// Enhanced content script with unit switching support

let overlay = null;
let isDragging = false;
let currentX;
let currentY;
let initialX;
let initialY;
let xOffset = 0;
let yOffset = 0;
let speedValue = '--';
let speedKbps = 0;
let useKbps = false;
let currentTheme = 'dark';

// Create overlay immediately
function createOverlay() {
  if (overlay) return;
  
  overlay = document.createElement('div');
  overlay.id = 'speed-monitor-overlay';
  overlay.innerHTML = `
    <div class="speed-monitor-content">
      <div class="speed-monitor-label">SPEED</div>
      <div class="speed-monitor-value">${speedValue}</div>
      <div class="speed-monitor-unit-toggle" title="Switch units">⇄</div>
    </div>
  `;
  
  if (document.documentElement) {
    document.documentElement.appendChild(overlay);
  } else {
    const checkInterval = setInterval(() => {
      if (document.documentElement) {
        clearInterval(checkInterval);
        document.documentElement.appendChild(overlay);
        setupOverlay();
      }
    }, 10);
    return;
  }
  
  setupOverlay();
}

function setupOverlay() {
  if (!overlay) return;
  
  // Load saved preferences
  chrome.storage.local.get(['overlayX', 'overlayY', 'useKbps', 'theme'], (result) => {
    if (result.overlayX !== undefined && result.overlayY !== undefined) {
      xOffset = result.overlayX;
      yOffset = result.overlayY;
    } else {
      xOffset = Math.max(window.innerWidth - 150, 0);
      yOffset = 20;
    }
    
    useKbps = result.useKbps || false;
    currentTheme = result.theme || 'dark';
    
    applyTheme(currentTheme);
    setTranslate(xOffset, yOffset, overlay);
  });
  
  // Add drag event listeners
  overlay.addEventListener('mousedown', dragStart);
  document.addEventListener('mousemove', drag);
  document.addEventListener('mouseup', dragEnd);
  
  // Add unit toggle listener
  const toggleBtn = overlay.querySelector('.speed-monitor-unit-toggle');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleUnits();
    });
  }
  
  // Request current speed immediately
  chrome.runtime.sendMessage({ type: 'GET_CURRENT_SPEED' }, (response) => {
    if (response && response.speed) {
      updateSpeed(response.speed, response.speedKbps);
    }
  });
}

function toggleUnits() {
  useKbps = !useKbps;
  chrome.storage.local.set({ useKbps: useKbps });
  
  // Update display immediately with current speed
  if (speedKbps > 0) {
    const formatted = formatSpeed(speedKbps, useKbps);
    updateSpeedDisplay(formatted);
  }
  
  // Log for debugging
  console.log(`Unit toggled to: ${useKbps ? 'Kbps' : 'Mbps'}, Speed: ${speedKbps} Kbps = ${(speedKbps/1024).toFixed(2)} Mbps`);
}

function formatSpeed(kbps, forceKbps = false) {
  if (!kbps || kbps === 0) return '--';
  
  const mbps = kbps / 1024;
  
  if (forceKbps) {
    // User wants Kbps - always show in Kbps
    return `${Math.round(kbps)} Kbps`;
  } else {
    // User wants Mbps - convert if >= 1 Mbps
    if (mbps >= 1) {
      return `${mbps.toFixed(2)} Mbps`;
    } else {
      // Less than 1 Mbps, show in Kbps
      return `${Math.round(kbps)} Kbps`;
    }
  }
}

function applyTheme(theme) {
  if (!overlay) return;
  
  const content = overlay.querySelector('.speed-monitor-content');
  if (!content) return;
  
  overlay.setAttribute('data-theme', theme);
  
  // Themes are now handled by CSS classes
}

function dragStart(e) {
  if (e.target === overlay || overlay.contains(e.target)) {
    // Don't drag if clicking the unit toggle button
    if (e.target.classList.contains('speed-monitor-unit-toggle')) {
      return;
    }
    
    e.preventDefault();
    initialX = e.clientX - xOffset;
    initialY = e.clientY - yOffset;
    isDragging = true;
    overlay.style.cursor = 'grabbing';
  }
}

function drag(e) {
  if (isDragging) {
    e.preventDefault();
    
    currentX = e.clientX - initialX;
    currentY = e.clientY - initialY;
    
    xOffset = currentX;
    yOffset = currentY;
    
    setTranslate(currentX, currentY, overlay);
  }
}

function dragEnd() {
  if (isDragging) {
    initialX = currentX;
    initialY = currentY;
    isDragging = false;
    overlay.style.cursor = 'grab';
    
    chrome.storage.local.set({
      overlayX: xOffset,
      overlayY: yOffset
    });
  }
}

function setTranslate(xPos, yPos, el) {
  if (!el) return;
  el.style.transform = `translate(${xPos}px, ${yPos}px)`;
}

function updateSpeedDisplay(speed) {
  speedValue = speed;
  if (overlay) {
    const valueElement = overlay.querySelector('.speed-monitor-value');
    if (valueElement) {
      valueElement.textContent = speed;
    }
  }
}

function updateSpeed(speed, kbps) {
  // Store the actual Kbps value
  speedKbps = kbps || 0;
  
  // If we have a valid speed, format it according to user preference
  if (speedKbps > 0) {
    const formatted = formatSpeed(speedKbps, useKbps);
    updateSpeedDisplay(formatted);
  } else {
    // For error states like "N/A" or "Paused"
    updateSpeedDisplay(speed);
  }
}

// Listen for speed updates from background script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'SPEED_UPDATE') {
    updateSpeed(message.speed, message.speedKbps);
  }
  
  if (message.type === 'THEME_CHANGE') {
    currentTheme = message.theme;
    applyTheme(message.theme);
  }
  
  if (message.type === 'UNIT_TOGGLE') {
    useKbps = message.useKbps;
    // Re-format current speed with new unit preference
    if (speedKbps > 0) {
      const formatted = formatSpeed(speedKbps, useKbps);
      updateSpeedDisplay(formatted);
    }
  }
});

// Initialize overlay immediately
createOverlay();

// Ensure overlay exists after DOM loads
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    if (!overlay || !document.body.contains(overlay)) {
      createOverlay();
    }
  });
} else if (!overlay) {
  createOverlay();
}

// Re-check after a short delay
setTimeout(() => {
  if (!overlay || !document.documentElement.contains(overlay)) {
    createOverlay();
  }
}, 100);