const http = require('http');
const fs = require('fs');
const path = require('path');

const server = http.createServer((req, res) => {
   let file = req.url === '/' ? 'index.html' : req.url.slice(1);
   let filePath = path.join(__dirname, 'frontend', file);

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end('Page not found');
    }
    res.writeHead(200, {'Content-Type': 'text/html'});
    res.end(data);
  });
});

 server.listen(process.env.PORT || 3000, () => {
  console.log('Server running');
});