// Run after updating release.js and before deploying the application.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),root=__dirname;
const read=f=>fs.readFileSync(path.join(root,f));
const version=read('release.js').toString().match(/MANUSCRIPT_VERSION\s*=\s*'([0-9]{8}-[0-9]{4})'/)?.[1];
const assets=read('sw.js').toString().match(/const ASSETS=\[([^\]]+)\]/)?.[1];
if(!version||!assets)throw Error('Invalid release configuration');
const files={};
for(const match of assets.matchAll(/'([^']+)'/g)){
 const name=match[1];files[name]=crypto.createHash('sha256').update(read(name)).digest('hex');
}
fs.writeFileSync(path.join(root,'bundle-hashes.json'),JSON.stringify({version,files},null,2)+'\n');
