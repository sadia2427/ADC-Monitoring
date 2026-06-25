const puppeteer = require('puppeteer');
const fs = require('fs');

async function testScrape() {
  console.log('Starting Puppeteer test...');
  try {
    const browser = await puppeteer.launch({
      headless: "new",
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--ignore-certificate-errors']
    });
    
    const page = await browser.newPage();
    console.log('Navigating to http://172.16.16.14:7007 ...');
    
    // Go to the login page
    await page.goto('http://172.16.16.14:7007', { waitUntil: 'networkidle2', timeout: 30000 });
    
    const html = await page.content();
    fs.writeFileSync('C:/Users/user/.gemini/antigravity/scratch/fimi-login.html', html);
    console.log('Login page HTML saved to scratch/fimi-login.html');
    
    // Try to guess login fields and log in
    // Usually it's an input for username and password
    const userInputs = await page.$$('input[type="text"]');
    const passInputs = await page.$$('input[type="password"]');
    const buttons = await page.$$('button, input[type="submit"], input[type="button"]');
    
    if (userInputs.length > 0 && passInputs.length > 0) {
      console.log('Found login fields. Attempting login...');
      await userInputs[0].type('rblwebfimi');
      await passInputs[0].type('rupali123');
      
      // Hit enter or click button
      await Promise.all([
        page.keyboard.press('Enter'),
        page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }).catch(() => console.log('Navigation wait timeout'))
      ]);
      
      const dashboardHtml = await page.content();
      fs.writeFileSync('C:/Users/user/.gemini/antigravity/scratch/fimi-dashboard.html', dashboardHtml);
      console.log('Dashboard HTML saved to scratch/fimi-dashboard.html');
      
      // Let's try navigating to the ATM page as seen in the code:
      // action_tw.php?mode_action=atm&pg=0
      console.log('Navigating to ATM list...');
      await page.goto('http://172.16.16.14:7007/action_tw.php?mode_action=atm&pg=0', { waitUntil: 'networkidle2', timeout: 30000 });
      
      const atmHtml = await page.content();
      fs.writeFileSync('C:/Users/user/.gemini/antigravity/scratch/fimi-atm.html', atmHtml);
      console.log('ATM list HTML saved to scratch/fimi-atm.html');
    }
    
    await browser.close();
    console.log('Test complete!');
  } catch (err) {
    console.error('Error in Puppeteer test:', err);
  }
}

testScrape();
