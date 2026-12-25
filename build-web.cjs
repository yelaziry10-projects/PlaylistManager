const fs=require('node: fs');
const path=require('node: path');
fs.mkdirSync('www', {recursive: true});

for(const file of fs.readdirSync(.)){
    const ext=path.extname(file);

    if(['.html', '.js', '.png'].includes(ext)
        || file==='manifest.json'){
    fs.copyFileSync(file, path.join('www', file));
    }
}

console.log('Web assests copied successfully');