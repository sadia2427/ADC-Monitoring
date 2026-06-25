/**
 * public/js/app.js
 * Main frontend application logic for the ADC Monitoring Dashboard.
 * Handles API requests, dynamic UI rendering, role-based visibility, and Socket.IO.
 */

'use strict';

// ---------------------------------------------------------------------------
// Main Application Namespace
// ---------------------------------------------------------------------------
const App = {
  socket: null,
  devices: [],
  user: null,
  currentView: 'dashboard',
  currentSort: { NVR: 'name_asc', CAM: 'name_asc', ATM: 'name_asc' },
  deleteTargetId: null,

  // Initialize the application
  async init() {
    console.log('[App] Initializing dashboard...');
    this.startClock();
    
    // 1. Verify session
    const authenticated = await this.checkSession();
    if (!authenticated) return;

    // 2. Initialize Socket.IO
    this.initSocket();

    // 3. Setup Navigation & UI event listeners
    this.setupEventListeners();
    this.applyRoleCustomizations();

    // 4. Load initial dashboard data
    await this.refreshData();
  },

  // -------------------------------------------------------------------------
  // Session & Authentication
  // -------------------------------------------------------------------------
  async checkSession() {
    try {
      const res = await fetch('/api/auth/me');
      if (res.status === 401) {
        window.location.href = '/login.html';
        return false;
      }
      const result = await res.json();
      if (result.success) {
        this.user = result.data;
        return true;
      }
    } catch (err) {
      console.error('[App] Session check failed:', err);
    }
    window.location.href = '/login.html';
    return false;
  },

  logout() {
    this.showConfirm('Log Out', 'Are you sure you want to log out?', async () => {
      try {
        const res = await fetch('/api/auth/logout', { method: 'POST' });
        if (res.ok) {
          localStorage.removeItem('user');
          window.location.href = '/login.html';
        }
      } catch (err) {
        this.showToast('Logout failed', 'error');
      }
    });
  },

  applyRoleCustomizations() {
    if (!this.user) return;

    // Set profile info
    document.getElementById('userName').textContent = this.user.username;
    document.getElementById('userAvatar').textContent = this.user.username.charAt(0).toUpperCase();
    
    let roleLabel = 'Super Admin';
    if (this.user.role === 'nvr_admin') roleLabel = 'NVR Admin';
    if (this.user.role === 'atm_admin') roleLabel = 'ATM Admin';
    document.getElementById('userRole').textContent = roleLabel;

    // Role visibility rules
    if (this.user.role === 'nvr_admin') {
      // Hide ATM and CRM options from settings, disable ATM/CRM additions
      document.getElementById('navSettings')?.style.setProperty('display', 'none');
      document.getElementById('addAtmBtn')?.style.setProperty('display', 'none');
      document.getElementById('addCrmBtn')?.style.setProperty('display', 'none');
    } else if (this.user.role === 'atm_admin') {
      // Hide settings, disable NVR/CAM additions
      document.getElementById('navSettings')?.style.setProperty('display', 'none');
      document.getElementById('navNvr')?.style.setProperty('margin-top', '0');
      document.querySelector('button[onclick="App.openAddDeviceModal(\'NVR\')"]')?.style.setProperty('display', 'none');
      document.querySelector('button[onclick="App.openAddDeviceModal(\'CAM\')"]')?.style.setProperty('display', 'none');
    }
  },

  // -------------------------------------------------------------------------
  // Real-time Updates (Socket.IO)
  // -------------------------------------------------------------------------
  initSocket() {
    this.socket = io();

    const connDot = document.getElementById('connectionStatus');
    const connDotDot = connDot.querySelector('.status-dot');
    const connLabel = connDot.querySelector('.conn-label');

    this.socket.on('connect', () => {
      console.log('[socket] Connected to server.');
      connDotDot.className = 'status-dot online';
      connLabel.textContent = 'Live';
      connDot.title = 'Connected via Socket.IO';
    });

    this.socket.on('disconnect', () => {
      console.warn('[socket] Disconnected from server.');
      connDotDot.className = 'status-dot offline';
      connLabel.textContent = 'Disconnected';
      connDot.title = 'Server disconnected';
    });

    // Handle updates triggered by background monitoring
    this.socket.on('status_update', () => {
      console.log('[socket] Live status update received.');
      this.refreshData();
    });
  },

  // -------------------------------------------------------------------------
  // Navigation & Events
  // -------------------------------------------------------------------------
  setupEventListeners() {
    // Sidebar toggle (for mobile layout)
    document.getElementById('sidebarToggle').addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('active');
    });

    // View switching
    document.querySelectorAll('.nav-item').forEach(item => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        const viewName = item.getAttribute('data-view');
        this.switchView(viewName);
        document.getElementById('sidebar').classList.remove('active');
      });
    });

    // Auto-update NVR settings endpoint example when API key input changes
    document.getElementById('atm_api_key')?.addEventListener('input', (e) => {
      this.updateAtmEndpointExample(e.target.value);
    });
  },

  switchView(viewName) {
    if (!viewName) return;
    this.currentView = viewName;

    // Update nav links
    document.querySelectorAll('.nav-item').forEach(item => {
      if (item.getAttribute('data-view') === viewName) {
        item.classList.add('active');
      } else {
        item.classList.remove('active');
      }
    });

    // Update content area
    document.querySelectorAll('.view').forEach(view => {
      if (view.id === `view-${viewName}`) {
        view.classList.add('active');
      } else {
        view.classList.remove('active');
      }
    });

    // Update Header title
    const viewTitles = {
      dashboard: 'Dashboard',
      nvr: 'NVR Devices',
      cameras: 'Cameras',
      atm: 'ATM Devices',
      crm: 'CRM Devices',
      alerts: 'Alert Log',
      settings: 'Settings',
    };
    document.getElementById('viewTitle').textContent = viewTitles[viewName] || 'Monitor';

    // Lazy load views data
    if (viewName === 'settings') {
      this.loadSettings();
    } else if (viewName === 'alerts') {
      this.loadAlertLogs();
    } else {
      this.refreshData();
    }
  },

  // -------------------------------------------------------------------------
  // Data Loading & Rendering
  // -------------------------------------------------------------------------
  toggleSort(type, field) {
    if (field === 'name') {
      if (this.currentSort[type] === 'name_asc') {
        this.currentSort[type] = 'name_desc';
      } else {
        this.currentSort[type] = 'name_asc';
      }
    }
    this.renderTables();
  },

  applySorting(list, sortValue) {
    const sorted = [...list];
    switch (sortValue) {
      case 'name_asc':
        sorted.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case 'name_desc':
        sorted.sort((a, b) => b.name.localeCompare(a.name));
        break;
      // You can keep other sorting logic if you want to extend it later
      case 'status_on':
        sorted.sort((a, b) => {
          if (a.is_online === b.is_online) return a.name.localeCompare(b.name);
          return a.is_online ? -1 : 1;
        });
        break;
      case 'status_off':
        sorted.sort((a, b) => {
          if (a.is_online === b.is_online) return a.name.localeCompare(b.name);
          return !a.is_online ? -1 : 1;
        });
        break;
      case 'ip_asc':
        sorted.sort((a, b) => {
          const numA = (a.ip || '').split('.').map(n => +n).reduce((acc, val) => (acc << 8) + val, 0);
          const numB = (b.ip || '').split('.').map(n => +n).reduce((acc, val) => (acc << 8) + val, 0);
          return numA - numB;
        });
        break;
    }
    return sorted;
  },

  async refreshData() {
    try {
      // 1. Fetch Summary Stats
      const statsRes = await fetch('/api/dashboard');
      const statsResult = await statsRes.json();
      if (statsResult.success) {
        this.renderSummary(statsResult.data);
        this.renderCriticalAlerts(statsResult.data.criticalAlerts);
      }

      // 2. Fetch All Devices
      const devicesRes = await fetch('/api/devices');
      const devicesResult = await devicesRes.json();
      if (devicesResult.success) {
        this.devices = devicesResult.data;
        this.renderGrids();
        this.renderTables();
      }
    } catch (err) {
      console.error('[App] Error refreshing data:', err);
    }
  },

  renderSummary(data) {
    // Update summary count pills in header
    document.getElementById('pillTotalCount').textContent = data.total;
    document.getElementById('pillOnlineCount').textContent = data.online;
    document.getElementById('pillOfflineCount').textContent = data.offline;

    // Update home view cards
    document.getElementById('totalDevices').textContent = data.total;
    document.getElementById('onlineDevices').textContent = data.online;
    document.getElementById('offlineDevices').textContent = data.offline;
    document.getElementById('nvrIssues').textContent = data.criticalAlerts.filter(d => d.type === 'NVR' && d.is_online && d.nvr_recording === 0).length;
  },

  renderCriticalAlerts(alerts) {
    const banner = document.getElementById('alertBanner');
    const list = document.getElementById('alertBannerList');
    list.innerHTML = '';

    if (!alerts || alerts.length === 0) {
      banner.style.display = 'none';
      return;
    }

    alerts.forEach(device => {
      const div = document.createElement('div');
      div.className = 'alert-item';

      let text = '';
      if (!device.is_online) {
        text = `🚨 <strong>${device.type} Down:</strong> ${device.name} (${device.ip}) is offline since ${device.down_since || 'just now'}.`;
      } else if (device.type === 'ATM') {
        if (device.atm_balance < 500000) {
          text = `💰 <strong>ATM Low Cash:</strong> ${device.name} balance is ${this.formatCurrency(device.atm_balance)} (under 5 Lakhs!).`;
        } else if (device.atm_status && device.atm_status !== 'Normal') {
          text = `⚠️ <strong>ATM Malfunction:</strong> ${device.name} reported error [${device.atm_status}].`;
        }
      }

      if (text) {
        div.innerHTML = `<span class="alert-item-desc">${text}</span>`;
        list.appendChild(div);
      }
    });

    banner.style.display = list.children.length > 0 ? 'block' : 'none';
  },

  renderGrids() {
    const nvrGrid = document.getElementById('nvrGrid');
    const camGrid = document.getElementById('camGrid');
    const atmGrid = document.getElementById('atmGrid');
    const crmGrid = document.getElementById('crmGrid');

    nvrGrid.innerHTML = '';
    camGrid.innerHTML = '';
    atmGrid.innerHTML = '';
    crmGrid.innerHTML = '';

    let nvrs = this.devices.filter(d => d.type === 'NVR');
    let cams = this.devices.filter(d => d.type === 'CAM');
    let atms = this.devices.filter(d => d.type === 'ATM');
    let crms = this.devices.filter(d => d.type === 'CRM');

    // Section headers counts
    document.getElementById('nvrSectionCount').textContent = `${nvrs.length} devices`;
    document.getElementById('camSectionCount').textContent = `${cams.length} devices`;
    document.getElementById('atmSectionCount').textContent = `${atms.length} devices`;
    document.getElementById('crmSectionCount').textContent = `${crms.length} devices`;

    // Render NVR Cards
    if (nvrs.length === 0) {
      nvrGrid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No NVR devices registered</div>';
    } else {
      nvrs.forEach(d => {
        nvrGrid.innerHTML += this.createDeviceCardHtml(d);
      });
    }

    // Render Camera Cards
    if (cams.length === 0) {
      camGrid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No cameras registered</div>';
    } else {
      cams.forEach(d => {
        camGrid.innerHTML += this.createDeviceCardHtml(d);
      });
    }

    // Render ATM Cards
    if (atms.length === 0) {
      atmGrid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No ATM devices registered</div>';
    } else {
      atms.forEach(d => {
        atmGrid.innerHTML += this.createDeviceCardHtml(d);
      });
    }

    // Render CRM Cards
    if (crms.length === 0) {
      crmGrid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No CRM devices registered</div>';
    } else {
      crms.forEach(d => {
        crmGrid.innerHTML += this.createDeviceCardHtml(d);
      });
    }
  },

  createDeviceCardHtml(device) {
    const statusClass = device.is_online ? 'online' : 'offline';
    const statusText = device.is_online ? 'Online' : 'Offline';

    let cardMetaHtml = '';
    let extraDetailsHtml = '';

    if (device.type === 'NVR') {
      const recordingText = device.is_online ? (device.nvr_recording ? 'Recording' : 'Not Recording') : 'N/A';
      const recordingClass = device.nvr_recording ? 'recording-ok' : 'recording-issue';
      cardMetaHtml = `
        <span class="device-latency">Ping: ${device.last_latency !== null ? Math.round(device.last_latency) + ' ms' : '--'}</span>
        <span class="device-card-badge ${recordingClass}">${recordingText}</span>
      `;
    } else if (device.type === 'CAM') {
      const parentNvr = this.devices.find(d => d.id === device.parent_nvr_id);
      cardMetaHtml = `
        <span class="device-latency">Ping: ${device.last_latency !== null ? Math.round(device.last_latency) + ' ms' : '--'}</span>
        <span style="font-size:0.75rem; color:var(--text-secondary)">${parentNvr ? 'NVR: ' + parentNvr.name : 'Standalone'}</span>
      `;
    } else if (device.type === 'ATM') {
      const isLowBalance = device.atm_balance < 500000;
      const isError = device.atm_status && device.atm_status !== 'Normal';
      extraDetailsHtml = `
        <div class="atm-details">
          <div class="atm-balance-row">
            <span>Cash Balance:</span>
            <span class="atm-balance-val ${isLowBalance ? 'low' : ''}">${this.formatCurrency(device.atm_balance)}</span>
          </div>
          <div class="atm-status-row">
            <span>ATM Status:</span>
            <span class="atm-status-val ${isError ? 'error' : ''}">${device.atm_status || 'Normal'}</span>
          </div>
        </div>
      `;
      cardMetaHtml = `
        <span class="device-latency">Ping: ${device.last_latency !== null ? Math.round(device.last_latency) + ' ms' : '--'}</span>
        <span style="font-size:0.75rem; color:var(--text-muted)">Update: ${device.atm_last_updated ? device.atm_last_updated.split(' ')[1] : '--'}</span>
      `;
    } else if (device.type === 'CRM') {
      cardMetaHtml = `
        <span class="device-latency">Ping: ${device.last_latency !== null ? Math.round(device.last_latency) + ' ms' : '--'}</span>
        <span style="font-size:0.75rem; color:var(--text-muted)">Loss: ${device.last_packet_loss}%</span>
      `;
    }

    return `
      <div class="device-card">
        <div class="device-card-header">
          <span class="device-card-name">${device.name}</span>
          <span class="status-dot ${statusClass}" title="${statusText}"></span>
        </div>
        <span class="device-card-ip">${device.ip}</span>
        ${extraDetailsHtml}
        <div class="device-card-location">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
          <span>${device.location || 'Unknown location'}</span>
        </div>
        <div class="device-card-meta">
          ${cardMetaHtml}
        </div>
      </div>
    `;
  },

  renderTables() {
    this.renderNvrTable();
    this.renderCamTable();
    this.renderAtmTable();
    this.renderCrmTable();
  },

  renderNvrTable() {
    const body = document.getElementById('nvrTableBody');
    const emptyState = document.getElementById('nvrEmptyState');
    const sortIcon = document.getElementById('nvrSortIcon');
    body.innerHTML = '';

    if (sortIcon) {
      sortIcon.textContent = this.currentSort['NVR'] === 'name_asc' ? '▲' : '▼';
    }

    let list = this.devices.filter(d => d.type === 'NVR');
    document.getElementById('nvrPageCount').textContent = `${list.length} devices`;
    list = this.applySorting(list, this.currentSort['NVR']);

    if (list.length === 0) {
      emptyState.style.display = 'block';
      document.getElementById('nvrTable').style.display = 'none';
      return;
    }

    emptyState.style.display = 'none';
    document.getElementById('nvrTable').style.display = 'table';

    list.forEach(d => {
      const isRecordClass = d.nvr_recording ? 'recording-ok' : 'recording-issue';
      const recordText = d.nvr_recording ? 'Recording' : 'Stop / Issue';
      
      const pingText = d.is_online ? `${Math.round(d.last_latency)} ms (${d.last_packet_loss}% loss)` : 'Offline';
      const statusClass = d.is_online ? 'online' : 'offline';

      const showActions = this.user.role === 'super_admin' || this.user.role === 'nvr_admin';

      body.innerHTML += `
        <tr>
          <td><span class="status-dot ${statusClass}"></span></td>
          <td><strong>${d.name}</strong></td>
          <td><span class="device-card-ip">${d.ip}</span></td>
          <td>${d.location || '--'}</td>
          <td>${pingText}</td>
          <td><span class="device-card-badge ${isRecordClass}">${recordText}</span></td>
          <td>${d.nvr_last_checked || '--'}</td>
          <td>
            <button class="btn btn-ghost btn-icon-only" onclick="App.checkNvrRecording(${d.id})" title="Trigger manual recording check">
              🔄
            </button>
            ${showActions ? `
              <button class="btn btn-ghost btn-icon-only" onclick="App.openEditDeviceModal(${d.id})" title="Edit">
                ✏️
              </button>
              <button class="btn btn-danger btn-icon-only" onclick="App.confirmDelete(${d.id})" title="Delete">
                🗑️
              </button>
            ` : ''}
          </td>
        </tr>
      `;
    });
  },

  renderCamTable() {
    const body = document.getElementById('camTableBody');
    const emptyState = document.getElementById('camEmptyState');
    const sortIcon = document.getElementById('camSortIcon');
    body.innerHTML = '';

    if (sortIcon) {
      sortIcon.textContent = this.currentSort['CAM'] === 'name_asc' ? '▲' : '▼';
    }

    let list = this.devices.filter(d => d.type === 'CAM');
    document.getElementById('camPageCount').textContent = `${list.length} devices`;
    list = this.applySorting(list, this.currentSort['CAM']);

    if (list.length === 0) {
      emptyState.style.display = 'block';
      document.getElementById('camTable').style.display = 'none';
      return;
    }

    emptyState.style.display = 'none';
    document.getElementById('camTable').style.display = 'table';

    list.forEach(d => {
      const parentNvr = this.devices.find(n => n.id === d.parent_nvr_id);
      const pingText = d.is_online ? `${Math.round(d.last_latency)} ms` : 'Offline';
      const statusClass = d.is_online ? 'online' : 'offline';

      const showActions = this.user.role === 'super_admin' || this.user.role === 'nvr_admin';

      body.innerHTML += `
        <tr>
          <td><span class="status-dot ${statusClass}"></span></td>
          <td><strong>${d.name}</strong></td>
          <td><span class="device-card-ip">${d.ip}</span></td>
          <td>${d.location || '--'}</td>
          <td>${parentNvr ? parentNvr.name : 'Standalone'}</td>
          <td>${pingText}</td>
          <td>
            ${showActions ? `
              <button class="btn btn-ghost btn-icon-only" onclick="App.openEditDeviceModal(${d.id})">✏️</button>
              <button class="btn btn-danger btn-icon-only" onclick="App.confirmDelete(${d.id})">🗑️</button>
            ` : '--'}
          </td>
        </tr>
      `;
    });
  },

  renderAtmTable() {
    const body = document.getElementById('atmTableBody');
    const emptyState = document.getElementById('atmEmptyState');
    const sortIcon = document.getElementById('atmSortIcon');
    body.innerHTML = '';

    if (sortIcon) {
      sortIcon.textContent = this.currentSort['ATM'] === 'name_asc' ? '▲' : '▼';
    }

    let list = this.devices.filter(d => d.type === 'ATM');
    document.getElementById('atmPageCount').textContent = `${list.length} devices`;
    list = this.applySorting(list, this.currentSort['ATM']);

    if (list.length === 0) {
      emptyState.style.display = 'block';
      document.getElementById('atmTable').style.display = 'none';
      return;
    }

    emptyState.style.display = 'none';
    document.getElementById('atmTable').style.display = 'table';

    list.forEach(d => {
      const pingText = d.is_online ? `${Math.round(d.last_latency)} ms` : 'Offline';
      const statusClass = d.is_online ? 'online' : 'offline';
      
      const isLowBalance = d.atm_balance < 500000;
      const isError = d.atm_status && d.atm_status !== 'Normal';

      const showActions = this.user.role === 'super_admin' || this.user.role === 'atm_admin';

      body.innerHTML += `
        <tr>
          <td><span class="status-dot ${statusClass}"></span></td>
          <td><strong>${d.name}</strong></td>
          <td><span class="device-card-ip">${d.ip}</span></td>
          <td>${d.location || '--'}</td>
          <td>${pingText}</td>
          <td class="atm-balance-val ${isLowBalance ? 'low' : ''}" style="font-weight: 700;">${this.formatCurrency(d.atm_balance)}</td>
          <td class="atm-status-val ${isError ? 'error' : ''}" style="font-weight: 600;">${d.atm_status || 'Normal'}</td>
          <td>${d.atm_last_updated || '--'}</td>
          <td>
            ${showActions ? `
              <button class="btn btn-ghost btn-icon-only" onclick="App.openEditDeviceModal(${d.id})">✏️</button>
              <button class="btn btn-danger btn-icon-only" onclick="App.confirmDelete(${d.id})">🗑️</button>
            ` : '--'}
          </td>
        </tr>
      `;
    });
  },

  renderCrmTable() {
    const body = document.getElementById('crmTableBody');
    const emptyState = document.getElementById('crmEmptyState');
    body.innerHTML = '';

    const list = this.devices.filter(d => d.type === 'CRM');

    if (list.length === 0) {
      emptyState.style.display = 'block';
      document.getElementById('crmTable').style.display = 'none';
      return;
    }

    emptyState.style.display = 'none';
    document.getElementById('crmTable').style.display = 'table';

    list.forEach(d => {
      const pingText = d.is_online ? `${Math.round(d.last_latency)} ms (${d.last_packet_loss}% loss)` : 'Offline';
      const statusClass = d.is_online ? 'online' : 'offline';

      const showActions = this.user.role === 'super_admin' || this.user.role === 'atm_admin';

      body.innerHTML += `
        <tr>
          <td><span class="status-dot ${statusClass}"></span></td>
          <td><strong>${d.name}</strong></td>
          <td><span class="device-card-ip">${d.ip}</span></td>
          <td>${d.location || '--'}</td>
          <td>${pingText}</td>
          <td>
            ${showActions ? `
              <button class="btn btn-ghost btn-icon-only" onclick="App.openEditDeviceModal(${d.id})">✏️</button>
              <button class="btn btn-danger btn-icon-only" onclick="App.confirmDelete(${d.id})">🗑️</button>
            ` : '--'}
          </td>
        </tr>
      `;
    });
  },

  // -------------------------------------------------------------------------
  // Device CRUD Actions
  // -------------------------------------------------------------------------
  openAddDeviceModal(type) {
    document.getElementById('deviceModalTitle').textContent = `Add ${type}`;
    document.getElementById('deviceId').value = '';
    document.getElementById('deviceName').value = '';
    document.getElementById('deviceIp').value = '';
    document.getElementById('deviceType').value = type;
    document.getElementById('deviceLocation').value = '';
    document.getElementById('deviceNotes').value = '';
    
    document.getElementById('hikUsername').value = 'admin';
    document.getElementById('hikPassword').value = '';

    this.populateParentNvrDropdown();
    this.toggleDeviceTypeFields();

    document.getElementById('deviceModalOverlay').classList.add('active');
  },

  openEditDeviceModal(id) {
    const device = this.devices.find(d => d.id === id);
    if (!device) return;

    document.getElementById('deviceModalTitle').textContent = 'Edit Device';
    document.getElementById('deviceId').value = device.id;
    document.getElementById('deviceName').value = device.name;
    document.getElementById('deviceIp').value = device.ip;
    document.getElementById('deviceType').value = device.type;
    document.getElementById('deviceLocation').value = device.location || '';
    document.getElementById('deviceNotes').value = device.notes || '';
    
    document.getElementById('hikUsername').value = device.hik_username || 'admin';
    document.getElementById('hikPassword').value = device.hik_password || '';

    this.populateParentNvrDropdown(device.parent_nvr_id);
    this.toggleDeviceTypeFields();

    document.getElementById('deviceModalOverlay').classList.add('active');
  },

  closeDeviceModal() {
    document.getElementById('deviceModalOverlay').classList.remove('active');
  },

  toggleDeviceTypeFields() {
    const type = document.getElementById('deviceType').value;
    const nvrFields = document.getElementById('nvrFields');
    const camFields = document.getElementById('camFields');

    if (type === 'NVR') {
      nvrFields.style.display = 'block';
      camFields.style.display = 'none';
    } else if (type === 'CAM') {
      nvrFields.style.display = 'none';
      camFields.style.display = 'block';
    } else {
      // ATM or CRM
      nvrFields.style.display = 'none';
      camFields.style.display = 'none';
    }
  },

  populateParentNvrDropdown(selectedId = null) {
    const dropdown = document.getElementById('parentNvrId');
    dropdown.innerHTML = '<option value="">None (standalone)</option>';

    const nvrs = this.devices.filter(d => d.type === 'NVR');
    nvrs.forEach(n => {
      const selectedAttr = selectedId === n.id ? 'selected' : '';
      dropdown.innerHTML += `<option value="${n.id}" ${selectedAttr}>${n.name} (${n.ip})</option>`;
    });
  },

  async saveDevice() {
    const id = document.getElementById('deviceId').value;
    const name = document.getElementById('deviceName').value.trim();
    const ip = document.getElementById('deviceIp').value.trim();
    const type = document.getElementById('deviceType').value;
    const location = document.getElementById('deviceLocation').value.trim();
    const notes = document.getElementById('deviceNotes').value.trim();
    
    const hik_username = document.getElementById('hikUsername').value.trim();
    const hik_password = document.getElementById('hikPassword').value;
    const parent_nvr_id = document.getElementById('parentNvrId').value || null;

    if (!name || !ip) {
      this.showToast('Name and IP Address are required', 'warning');
      return;
    }

    const payload = {
      name,
      ip,
      type,
      location,
      notes,
      hik_username: type === 'NVR' ? hik_username : null,
      hik_password: type === 'NVR' ? hik_password : null,
      parent_nvr_id: type === 'CAM' ? (parent_nvr_id ? Number(parent_nvr_id) : null) : null,
    };

    try {
      let response;
      if (id) {
        // Edit Mode
        response = await fetch(`/api/devices/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } else {
        // Add Mode
        response = await fetch('/api/devices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      }

      const result = await response.json();

      if (response.ok && result.success) {
        this.showToast(id ? 'Device updated' : 'Device added', 'success');
        this.closeDeviceModal();
        await this.refreshData();
      } else {
        this.showToast(result.error || 'Failed to save device', 'error');
      }
    } catch (err) {
      console.error('[App] Error saving device:', err);
      this.showToast('Connection failed', 'error');
    }
  },

  confirmDelete(id) {
    const device = this.devices.find(d => d.id === id);
    if (!device) return;

    this.deleteTargetId = id;
    this.showConfirm(
      'Delete Device',
      `Are you sure you want to delete device <strong>${device.name}</strong> (${device.ip})?`,
      async () => {
        try {
          const res = await fetch(`/api/devices/${this.deleteTargetId}`, { method: 'DELETE' });
          const result = await res.json();
          if (res.ok && result.success) {
            this.showToast('Device deleted successfully', 'success');
            await this.refreshData();
          } else {
            this.showToast(result.error || 'Failed to delete device', 'error');
          }
        } catch (err) {
          this.showToast('Delete connection error', 'error');
        } finally {
          this.deleteTargetId = null;
        }
      }
    );
  },

  async checkNvrRecording(id) {
    this.showToast('Checking NVR recording status...', 'info');
    try {
      const res = await fetch(`/api/devices/${id}/check-nvr`, { method: 'POST' });
      const result = await res.json();
      if (res.ok && result.success) {
        const isRec = result.data.isRecording;
        this.showToast(
          isRec ? 'NVR is actively recording!' : 'NVR is NOT recording / Warning!',
          isRec ? 'success' : 'warning'
        );
        await this.refreshData();
      } else {
        this.showToast(result.error || 'Recording check failed', 'error');
      }
    } catch (err) {
      this.showToast('Connection failed', 'error');
    }
  },

  // -------------------------------------------------------------------------
  // Settings view
  // -------------------------------------------------------------------------
  async loadSettings() {
    try {
      const res = await fetch('/api/settings');
      const result = await res.json();
      if (res.ok && result.success) {
        this.settings = result.data;
        
        // Fill fields
        for (const [key, value] of Object.entries(this.settings)) {
          const el = document.getElementById(key);
          if (el) {
            if (el.type === 'checkbox') {
              el.checked = value === 'true';
            } else {
              el.value = value;
            }
          }
        }
        this.updateAtmEndpointExample(this.settings.atm_api_key);
      }
    } catch (err) {
      console.error('[App] loadSettings error:', err);
    }
  },

  updateAtmEndpointExample(apiKey) {
    const key = apiKey || 'adc_atm_secret_key_2026';
    const serverIp = window.location.host;
    const field = document.getElementById('atm_endpoint_example');
    if (field) {
      field.value = `http://${serverIp}/api/atm/status?apiKey=${key}`;
    }
  },

  async saveSettings() {
    const updates = {};
    const keys = [
      'smtp_host', 'smtp_port', 'smtp_user', 'smtp_pass', 'smtp_from', 'smtp_secure', 'email_recipients',
      'sms_api_url', 'sms_api_method', 'sms_api_headers', 'sms_api_body_template', 'sms_recipients',
      'ping_interval_minutes', 'nvr_check_interval_minutes', 'email_alert_after_minutes', 'sms_alert_after_minutes',
      'atm_api_key'
    ];

    keys.forEach(key => {
      const el = document.getElementById(key);
      if (el) {
        if (el.type === 'checkbox') {
          updates[key] = el.checked ? 'true' : 'false';
        } else {
          updates[key] = el.value.trim();
        }
      }
    });

    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const result = await res.json();
      if (res.ok && result.success) {
        this.showToast('Settings saved successfully', 'success');
        this.settings = result.data;
      } else {
        this.showToast(result.error || 'Failed to save settings', 'error');
      }
    } catch (err) {
      this.showToast('Connection failed', 'error');
    }
  },

  // Test notification triggers
  testEmail() {
    const email = prompt('Enter recipient email for SMTP test:');
    if (!email) return;
    this.showToast('Sending SMTP test email...', 'info');
    fetch('/api/settings/test-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: email })
    })
    .then(res => res.json())
    .then(res => {
      if (res.success) this.showToast('Test email sent successfully!', 'success');
      else this.showToast(res.error || 'SMTP test failed', 'error');
    })
    .catch(() => this.showToast('Connection error', 'error'));
  },

  testSms() {
    const phone = prompt('Enter recipient phone number for SMS test:');
    if (!phone) return;
    this.showToast('Sending test SMS...', 'info');
    fetch('/api/settings/test-sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: phone, message: 'ADC Monitor Test SMS' })
    })
    .then(res => res.json())
    .then(res => {
      if (res.success) this.showToast('Test SMS sent successfully!', 'success');
      else this.showToast(res.error || 'SMS test failed', 'error');
    })
    .catch(() => this.showToast('Connection error', 'error'));
  },

  // -------------------------------------------------------------------------
  // Alert logs view
  // -------------------------------------------------------------------------
  async loadAlertLogs() {
    try {
      const res = await fetch('/api/alerts?limit=50');
      const result = await res.json();
      const body = document.getElementById('alertsTableBody');
      const emptyState = document.getElementById('alertsEmptyState');
      
      body.innerHTML = '';

      if (!res.ok || !result.success || result.data.length === 0) {
        emptyState.style.display = 'block';
        document.getElementById('alertsTable').style.display = 'none';
        return;
      }

      emptyState.style.display = 'none';
      document.getElementById('alertsTable').style.display = 'table';

      result.data.forEach(log => {
        const device = this.devices.find(d => d.id === log.device_id);
        const deviceName = device ? `${device.name} (${device.ip})` : `Device ID: ${log.device_id}`;
        const typeBadge = log.alert_type.toUpperCase();
        const successText = log.success ? 'Success' : 'Failed';
        const successClass = log.success ? 'recording-ok' : 'recording-issue';

        body.innerHTML += `
          <tr>
            <td>${log.sent_at}</td>
            <td><strong>${deviceName}</strong></td>
            <td><span class="pill" style="border:none; padding: 0.15rem 0.5rem; font-size:0.75rem;">${typeBadge}</span></td>
            <td>${log.message}</td>
            <td><span class="device-card-badge ${successClass}">${successText}</span></td>
          </tr>
        `;
      });
    } catch (err) {
      console.error('[App] loadAlertLogs error:', err);
    }
  },

  async clearAllAlerts() {
    if (!confirm('Are you sure you want to clear all alert logs?')) return;
    try {
      const res = await fetch('/api/alerts', { method: 'DELETE' });
      if (res.ok) {
        this.showToast('Alert logs cleared', 'success');
        await this.loadAlertLogs();
      }
    } catch (err) {
      this.showToast('Connection failed', 'error');
    }
  },

  // -------------------------------------------------------------------------
  // Dialogs & Toasts UI Helpers
  // -------------------------------------------------------------------------
  showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let icon = 'ℹ️';
    if (type === 'success') icon = '✅';
    if (type === 'error') icon = '❌';
    if (type === 'warning') icon = '⚠️';

    toast.innerHTML = `<span>${icon}</span> <span>${message}</span>`;
    container.appendChild(toast);

    // Fade out and remove
    setTimeout(() => {
      toast.style.animation = 'toastIn 0.3s cubic-bezier(0.68, -0.55, 0.27, 1.55) reverse forwards';
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  },

  showConfirm(title, message, onOk) {
    const overlay = document.getElementById('confirmOverlay');
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMessage').innerHTML = message;
    
    const cancelBtn = document.getElementById('confirmCancel');
    const okBtn = document.getElementById('confirmOk');

    const closeConfirm = () => {
      overlay.classList.remove('active');
      okBtn.removeEventListener('click', okHandler);
      cancelBtn.removeEventListener('click', cancelHandler);
    };

    const okHandler = () => {
      onOk();
      closeConfirm();
    };

    const cancelHandler = () => {
      closeConfirm();
    };

    okBtn.addEventListener('click', okHandler);
    cancelBtn.addEventListener('click', cancelHandler);
    overlay.classList.add('active');
  },

  // Format integer to Bangladesh currency format (Lakhs)
  formatCurrency(value) {
    if (value === null || value === undefined) return '--';
    // Format as ৳XX,XX,XXX or simple comma separation
    return '৳ ' + Number(value).toLocaleString('en-IN');
  },

  startClock() {
    const clock = document.getElementById('headerClock');
    setInterval(() => {
      const now = new Date();
      clock.textContent = now.toLocaleTimeString();
    }, 1000);
  }
};

// Start the application when DOM is fully loaded
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
