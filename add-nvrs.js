const fs = require('fs');

const DB_PATH = 'C:/Users/user/.gemini/antigravity/scratch/adc-monitor/database/monitor-data.json';

const newNVRs = [
  { name: 'RBLMNK01-NVR', location: 'Mnikgnj Corp.', ip: '172.26.61.41' },
  { name: 'RBLNRG01-NVR', location: 'S.K Rd, Nryngnj', ip: '172.26.64.40' },
  { name: 'RBLDHK10-NVR', location: 'Khilgaon, DHK', ip: '172.26.9.40' },
  { name: 'RBLKUS01-NVR', location: 'Kushtia Corp.', ip: '172.26.127.41' },
  { name: 'RBLBSL02-NVR', location: 'Sadr Rd, BSL', ip: '172.26.130.41' },
  { name: 'RBLPAT01-NVR', location: 'New Town, Ptukhli', ip: '172.26.137.41' },
  { name: 'RBLSYL03-NVR', location: 'Mirabazar,SYL', ip: '172.26.101.40' },
  { name: 'RBLJML01-NVR', location: 'Jamlpur Corp.', ip: '172.26.77.40' },
  { name: 'RBLNET01-NVR', location: 'Netrokna Corp.', ip: '172.26.71.40' },
  { name: 'RBLMYN02-NVR', location: 'Trishal, MYN', ip: '172.26.70.40' },
  { name: 'RBLKSR01-NVR', location: 'Kishrgonj Corp.', ip: '172.26.72.40' },
  { name: 'RBLFNI01-NVR', location: 'Feni Corp.', ip: '172.26.115.40' },
  { name: 'RBLCTG03-NVR', location: 'Sadan, CTG', ip: '172.26.84.40' },
  { name: 'RBLPBN02-NVR', location: 'Pabna EPZ-2', ip: '172.27.87.160' },
  { name: 'RBLPBN03-NVR', location: 'Pabna Corp.', ip: '172.26.145.40' },
  { name: 'RBLCTG04-NVR', location: 'OR Nizm Rd, CTG', ip: '172.26.192.60' },
  { name: 'RBLRAJ05-NVR', location: 'Rajshahi Corp.', ip: '172.26.139.40' },
  { name: 'RBLDHK12-NVR', location: 'Purna Pltn, DHK', ip: '172.26.60.41' },
  { name: 'RBLRMT01-NVR', location: 'Banarpa, Rangmti', ip: '172.27.74.40' },
  { name: 'RBLSYL04-NVR', location: 'Rekabi Bzr, SYL', ip: '172.26.99.40' },
  { name: 'RBLCPI01-NVR', location: 'Chapai Corp.', ip: '172.26.140.41' },
  { name: 'RBLNTR01-NVR', location: 'Natore Corp.', ip: '172.26.143.40' },
  { name: 'RBLDHK13-NVR', location: 'Mirpur, DHK', ip: '172.26.37.40' },
  { name: 'RBNKLI01-NVR', location: 'Kabirhat, NKLI', ip: '172.27.15.40' },
  { name: 'RBMHPR01-NVR', location: 'Mehrpur Corp.', ip: '172.26.129.40' },
  { name: 'RBSHPR01-NVR', location: 'Sherpur Corp.', ip: '172.26.78.40' },
  { name: 'RBLDHK14-NVR', location: 'Local Office-2', ip: '172.26.2.39' },

  { name: 'RBLDHK15-NVR', location: 'Adabor, DHK', ip: '172.27.100.66' },
  { name: 'RBLDHK11-NVR', location: 'Mitford, DHK', ip: '172.26.52.40' },
  { name: 'RBLMYN03-NVR', location: 'Kachijhuli, MYN', ip: '172.27.87.40' },
  // RBMUNG01 is skipped because it's already in the DB as ID 1
  { name: 'RBLBSL03-NVR', location: 'Sagrdi Bzr, BSL', ip: '172.26.134.40' },
  { name: 'RBLPBN04-NVR', location: 'Ishwardi, Pbna', ip: '172.27.8.40' },
  { name: 'RBLDHK16-NVR', location: 'Savar, DHK', ip: '172.27.7.240' },
  { name: 'RBNILP01-NVR', location: 'Nilphamari', ip: '172.26.150.40' },
  { name: 'RBLDHK17-NVR', location: 'Hatkhola, DHK', ip: '172.26.23.41' },
  { name: 'RBCHAD01-NVR', location: 'Notunbazar, Chadpur', ip: '172.26.108.40' },
  { name: 'RBNILP02-NVR', location: 'Saidpur, Nilphamari', ip: '' }, // Blank IP in sheet
  { name: 'RBPIRJ01-NVR', location: 'Pirojpur', ip: '172.26.131.40' },
  { name: 'RBLDHK18-NVR', location: 'Moghbazar, DHK', ip: '172.27.106.66' }
];

const storeData = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
let nextId = Math.max(...storeData.devices.map(d => d.id), 0) + 1;

for (const nvr of newNVRs) {
  storeData.devices.push({
    id: nextId++,
    name: nvr.name,
    ip: nvr.ip,
    type: 'NVR',
    location: nvr.location,
    notes: '',
    hik_username: 'admin',
    hik_password: '185#Rup@li',
    parent_nvr_id: null,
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
  });
}

fs.writeFileSync(DB_PATH, JSON.stringify(storeData, null, 2), 'utf8');
console.log('Added ' + newNVRs.length + ' new NVR devices successfully!');
