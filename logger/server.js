// Tiny log receiver for testing: prints each batch so it shows up in Render's logs.
import http from 'node:http';
const ALLOW='https://taraweeh-captions.onrender.com';
http.createServer((req,res)=>{
  res.setHeader('Access-Control-Allow-Origin',ALLOW);
  if(req.method==='POST'&&req.url==='/log'){
    let body='';req.on('data',c=>{body+=c;if(body.length>50000)req.destroy();});
    req.on('end',()=>{for(const line of body.split('\n'))if(line.trim())console.log('TC '+line.slice(0,4000));res.end('ok');});
  }else res.end('ok');
}).listen(process.env.PORT||10000);
