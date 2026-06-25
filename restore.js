const fs = require('fs');

const DB_PATH = 'C:/Users/user/.gemini/antigravity/scratch/adc-monitor/database/monitor-data.json';

const initialDevices = [
  { id: 1, name: 'RBMUNG01', ip: '172.26.242.40', type: 'NVR', location: 'Louhajong', hik_username: 'admin', hik_password: '185#Rup@li' },
  { id: 2, name: 'RBLDHK01 Hatkhola-1', ip: '10.100.136.2', type: 'ATM' },
  { id: 3, name: 'RBLDHK02', ip: '10.100.136.10', type: 'ATM', location: 'Local Office' },
  
  { id: 4, name: 'RBLDHK01-NVR', ip: '172.26.23.41', type: 'NVR', location: 'RBLDHK01 Hatkhola-1', hik_username: 'admin', hik_password: '185#Rup@li' },
  { id: 5, name: 'RBLDHK01-CAM01', ip: '172.26.23.43', type: 'CAM', parent_nvr_id: 4 },
  { id: 6, name: 'RBLDHK01-CAM02', ip: '172.26.23.40', type: 'CAM', parent_nvr_id: 4 },
  { id: 7, name: 'RBLDHK01-ATM-GW', ip: '10.100.136.1', type: 'CRM' },
  
  { id: 8, name: 'RBLDHK02-NVR', ip: '172.26.2.120', type: 'NVR', location: 'RBLDHK02', hik_username: 'admin', hik_password: '185#Rup@li' },
  { id: 9, name: 'RBLDHK02-CAM01', ip: '172.26.2.119', type: 'CAM', parent_nvr_id: 8 },
  { id: 10, name: 'RBLDHK02-CAM02', ip: '172.26.2.122', type: 'CAM', parent_nvr_id: 8 },
  { id: 11, name: 'RBLDHK02-ATM-GW', ip: '10.100.136.9', type: 'CRM' },
  
  { id: 12, name: 'RBLRAJ01-ATM', ip: '10.100.136.6', type: 'ATM', location: 'RBLRAJ01' },
  { id: 13, name: 'RBLRAJ01-NVR', ip: '172.26.144.41', type: 'NVR', location: 'RBLRAJ01', hik_username: 'admin', hik_password: '185#Rup@li' },
  { id: 14, name: 'RBLRAJ01-CAM01', ip: '172.26.144.42', type: 'CAM', parent_nvr_id: 13 },
  { id: 15, name: 'RBLRAJ01-CAM02', ip: '172.26.144.43', type: 'CAM', parent_nvr_id: 13 },
  { id: 16, name: 'RBLRAJ01-ATM-GW', ip: '10.100.136.5', type: 'CRM' },

  { id: 17, name: 'RBLRAJ02-ATM', ip: '10.100.136.14', type: 'ATM', location: 'RBLRAJ02' },
  { id: 18, name: 'RBLRAJ02-NVR', ip: '172.26.168.41', type: 'NVR', location: 'RBLRAJ02', hik_username: 'admin', hik_password: '185#Rup@li' },
  { id: 19, name: 'RBLRAJ02-CAM01', ip: '172.26.168.42', type: 'CAM', parent_nvr_id: 18 },
  { id: 20, name: 'RBLRAJ02-CAM02', ip: '172.26.168.43', type: 'CAM', parent_nvr_id: 18 },
  { id: 21, name: 'RBLRAJ02-ATM-GW', ip: '10.100.136.13', type: 'CRM' },

  { id: 22, name: 'RBLRAJ03-ATM', ip: '10.100.136.18', type: 'ATM', location: 'RBLRAJ03' },
  { id: 23, name: 'RBLRAJ03-NVR', ip: '172.27.19.90', type: 'NVR', location: 'RBLRAJ03', hik_username: 'admin', hik_password: '185#Rup@li' },
  { id: 24, name: 'RBLRAJ03-CAM01', ip: '172.27.19.91', type: 'CAM', parent_nvr_id: 23 },
  { id: 25, name: 'RBLRAJ03-CAM02', ip: '172.27.19.92', type: 'CAM', parent_nvr_id: 23 },
  { id: 26, name: 'RBLRAJ03-ATM-GW', ip: '10.100.136.17', type: 'CRM' },
];

const newNVRs = [
  { name: 'RBLSYL01-NVR', ip: '172.26.95.40', location: 'Chowmohna, MoulviBzr' },
  { name: 'RBLDHK03-NVR', ip: '172.26.35.41', location: 'Cantt. DHK' },
  { name: 'RBLBSL01-NVR', ip: '172.26.138.41', location: 'PSTU' },
  { name: 'RBLCUM01-NVR', ip: '172.26.103.41', location: 'Cantt. Cumilla' },
  { name: 'RBLSYL02-NVR', ip: '172.26.217.41', location: 'Agri Uni, SYL' },
  { name: 'RBLRAJ04-NVR', ip: '172.26.176.41', location: 'TMSS, Bogra' },
  { name: 'RBLDHK04-NVR', ip: '172.27.88.66', location: 'Mugda, DHK' },
  { name: 'RBLDHK07-NVR', ip: '172.26.29.41', location: 'Gabtoli, DHK' },
  { name: 'RBLDHK05-NVR', ip: '172.26.41.41', location: 'Dhanmndi, DHK' },
  { name: 'RBLDHK06-NVR', ip: '172.26.36.41', location: 'Uttara, DHK' },
  { name: 'RBLMYN01-NVR', ip: '172.26.69.41', location: 'ChotoBazar, MYN' },
  { name: 'RBLTAN01-NVR', ip: '172.26.74.41', location: 'Tangail Corp.' },
  { name: 'RBLPBN01-NVR', ip: '172.27.87.160', location: 'Pabna EPZ' },
  { name: 'RBLTKR01-NVR', ip: '172.26.158.43', location: 'Thakrgaon Sadar' },
  { name: 'RBLDHK08-NVR', ip: '172.26.11.41', location: 'New Mrkt, DHK' },
  { name: 'RBLDHK09-NVR', ip: '172.26.13.41', location: 'Moghbazar, DHK' },
  { name: 'RBLCTG01-NVR', ip: '172.26.85.43', location: 'Agrabad, CTG' },
  { name: 'RBLCTG02-NVR', ip: '172.26.201.40', location: 'Commrcl Area, CTG' },
  { name: 'RBLKHL01-NVR', ip: '172.26.117.41', location: 'Sadan, Khulna' },
  { name: 'RBLKHL02-NVR', ip: '172.26.118.41', location: 'Daulatpur, Khulna' },
  { name: 'RBLJSR01-NVR', ip: '172.26.122.41', location: 'MK Road, JSR' },
  { name: 'RBLTAN02-NVR', ip: '172.26.160.41', location: 'Elenga, Tngil' },
  { name: 'RBLCUM02-NVR', ip: '172.27.20.246', location: 'Mnohrpr, Cumilla' },
  { name: 'RBLDIN01-NVR', ip: '172.26.156.40', location: 'Dinajpur Corp.' },
  { name: 'RBLRNG01-NVR', ip: '172.26.149.40', location: 'Rngpr(GL) Corp.' },
  { name: 'RBLRNG02-NVR', ip: '172.27.58.110', location: 'Ladies Br. Rngpr' },
  { name: 'RBLCOX01-NVR', ip: '172.26.86.40', location: 'Sadan, COX' }
];

let nextId = 27;
for (const nvr of newNVRs) {
  initialDevices.push({
    id: nextId++,
    name: nvr.name,
    ip: nvr.ip,
    type: 'NVR',
    location: nvr.location,
    hik_username: 'admin',
    hik_password: '185#Rup@li'
  });
}

// Normalize all devices to have required fields
const fullDevices = initialDevices.map(d => ({
  ...d,
  notes: d.notes || "",
  hik_username: d.hik_username || "",
  hik_password: d.hik_password || "",
  parent_nvr_id: d.parent_nvr_id || null,
  is_online: 0,
  last_ping_time: null,
  last_latency: null,
  last_packet_loss: null,
  consecutive_failures: 0,
  down_since: null,
  email_alert_sent: 0,
  sms_alert_sent: 0,
  created_at: new Date().toLocaleString('en-GB'),
  updated_at: new Date().toLocaleString('en-GB')
}));

const storeData = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
storeData.devices = fullDevices;
fs.writeFileSync(DB_PATH, JSON.stringify(storeData, null, 2), 'utf8');
console.log('Restored', fullDevices.length, 'devices!');
