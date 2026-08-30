const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'extension', 'dist');
const zipOutputDir = path.join(rootDir, 'web', 'public', 'downloads');
const zipOutputPath = path.join(zipOutputDir, 'mailflow-extension-v1.0.0.zip');

console.log('Building extension...');
execSync('npm run build', { cwd: path.join(rootDir, 'extension'), stdio: 'inherit' });

fs.mkdirSync(zipOutputDir, { recursive: true });

if (fs.existsSync(zipOutputPath)) {
  fs.unlinkSync(zipOutputPath);
}

console.log('Zipping extension package to:', zipOutputPath);

// Execute PowerShell Compress-Archive
const psCommand = `powershell -Command "Compress-Archive -Path '${distDir}\\*' -DestinationPath '${zipOutputPath}' -Force"`;
execSync(psCommand, { stdio: 'inherit' });

console.log('Successfully created Zip package:', zipOutputPath);
console.log('File size:', fs.statSync(zipOutputPath).size, 'bytes');
