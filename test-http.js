const http = require('http');
const fs = require('fs');

http.get('http://172.16.16.14:7007', (res) => {
  let data = '';
  console.log(`Status Code: ${res.statusCode}`);
  console.log('Headers:', res.headers);
  
  res.on('data', (chunk) => {
    data += chunk;
  });
  
  res.on('end', () => {
    console.log('Response body length:', data.length);
    fs.writeFileSync('C:/Users/user/.gemini/antigravity/scratch/fimi-index.html', data);
    console.log('Saved to scratch/fimi-index.html');
  });
}).on('error', (err) => {
  console.error('Error fetching FIMI:', err.message);
});
