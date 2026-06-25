const puppeteer = require('puppeteer-core');
const axios = require('axios');
const fs = require('fs');

// =============================================================================
// CONFIGURATION
// =============================================================================
const CONFIG = {
  FIMI_URL:  'http://172.16.16.14:7007',
  FIMI_USER: 'rblwebfimi',
  FIMI_PASS: 'rupali123',

  // localhost is correct since ADC Monitor runs on same PC
  ADC_API_URL: 'http://localhost:3000/api/atm/status',
  ADC_API_KEY: 'adc_atm_secret_key_2026',

  INTERVAL_MINUTES: 5,
  BROWSER_PATH: null  // Auto-detected below
};

// Auto-detect Microsoft Edge or Chrome on Windows
function findBrowserPath() {
  const paths = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  for (const p of paths) {
    if (fs.existsSync(p)) {
      console.log('[browser] Found browser at: ' + p);
      return p;
    }
  }
  throw new Error('No Chrome or Edge found! Install one or set CONFIG.BROWSER_PATH manually.');
}

async function scrapeFimiAndPush() {
  const now = new Date().toLocaleTimeString();
  console.log('\n[' + now + '] ===== Starting FIMI scrape cycle =====');

  let browser;
  try {
    const executablePath = CONFIG.BROWSER_PATH || findBrowserPath();
    browser = await puppeteer.launch({
      executablePath,
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--ignore-certificate-errors']
    });

    const page = await browser.newPage();
    page.setDefaultTimeout(30000);

    // Step 1: Login
    console.log('[fimi] Navigating to login page...');
    await page.goto(CONFIG.FIMI_URL, { waitUntil: 'networkidle2' });

    const userInput = await page.$('input[type="text"]');
    const passInput = await page.$('input[type="password"]');

    if (!userInput || !passInput) {
      console.log('[fimi] Login fields not found — assuming already logged in.');
    } else {
      await userInput.click({ clickCount: 3 });
      await userInput.type(CONFIG.FIMI_USER);
      await passInput.click({ clickCount: 3 });
      await passInput.type(CONFIG.FIMI_PASS);
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => {}),
        page.keyboard.press('Enter'),
      ]);
      console.log('[fimi] Logged in successfully.');
    }

    // Step 2: Navigate to ATM list
    console.log('[fimi] Loading ATM list...');
    await page.goto(CONFIG.FIMI_URL + '/action_tw.php?mode_action=atm&pg=0', { waitUntil: 'networkidle2' });
    await page.waitForSelector('table', { timeout: 20000 });

    // Step 3: Save raw HTML for debugging
    const html = await page.content();
    fs.writeFileSync('fimi-atm-debug.html', html);
    console.log('[fimi] Saved raw ATM page HTML to fimi-atm-debug.html');

    // Step 4: Extract headers and rows
    const headers = await page.$$eval('table thead th, table thead td', ths =>
      ths.map(th => th.innerText.trim())
    ).catch(() => []);

    const rows = await page.$$eval('table tbody tr', trs => {
      return trs.map(tr => {
        return Array.from(tr.querySelectorAll('td')).map(td => td.innerText.trim());
      }).filter(r => r.length > 1);
    }).catch(() => []);

    if (rows.length === 0) {
      console.warn('[fimi] No rows found! Check fimi-atm-debug.html to inspect the page.');
      return;
    }

    console.log('[fimi] Headers: [' + headers.join(', ') + ']');
    console.log('[fimi] Found ' + rows.length + ' ATM rows. First row sample:', rows[0]);

    // Step 5: Auto-detect column positions
    const nameIdx    = headers.findIndex(h => /name|term|atm/i.test(h));
    const balanceIdx = headers.findIndex(h => /bal|amount|cash|remain/i.test(h));
    const statusIdx  = headers.findIndex(h => /stat|err|fault|state|cond/i.test(h));

    console.log('[fimi] Column mapping — Name:' + nameIdx + ', Balance:' + balanceIdx + ', Status:' + statusIdx);

    // Step 6: Push to ADC Monitor API
    let pushedCount = 0;
    for (const row of rows) {
      const atmName    = nameIdx    >= 0 ? row[nameIdx]    : row[0];
      const atmBalance = balanceIdx >= 0 ? parseFloat((row[balanceIdx] || '0').replace(/[^0-9.-]+/g, '')) || 0 : 0;
      const atmStatus  = statusIdx  >= 0 ? row[statusIdx]  : 'Normal';

      if (!atmName) continue;

      try {
        await axios.post(CONFIG.ADC_API_URL, {
          name: atmName,
          balance: atmBalance,
          status: atmStatus || 'Normal',
          is_online: true
        }, {
          headers: { 'x-api-key': CONFIG.ADC_API_KEY },
          timeout: 5000
        });
        console.log('  OK ' + atmName + ': Balance=' + atmBalance + ', Status=' + atmStatus);
        pushedCount++;
      } catch (err) {
        console.error('  FAIL ' + atmName + ': ' + err.message);
      }
    }

    console.log('[fimi] Done! Pushed ' + pushedCount + '/' + rows.length + ' ATMs to ADC Monitor.');

  } catch (err) {
    console.error('[fimi] CRITICAL ERROR:', err.message);
  } finally {
    if (browser) await browser.close();
  }
}

// Main
console.log('================================================');
console.log(' Tranzware FIMI to ADC Monitor Bridge Scraper  ');
console.log('================================================');
console.log(' FIMI URL:  ' + CONFIG.FIMI_URL);
console.log(' ADC API:   ' + CONFIG.ADC_API_URL);
console.log(' Interval:  Every ' + CONFIG.INTERVAL_MINUTES + ' minutes');
console.log('================================================\n');

scrapeFimiAndPush();
setInterval(scrapeFimiAndPush, CONFIG.INTERVAL_MINUTES * 60 * 1000);