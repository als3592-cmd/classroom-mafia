// qrcode-terminal 안의 QRCode 모듈들을 브라우저용 파일 하나로 묶는다.
// 사용: node scripts/bundle-qr.cjs <qrcode-terminal/vendor/QRCode 경로>
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
const files = fs.readdirSync(dir).filter(f => f.endsWith('.js'));
let out = '/* QR 코드 생성기: Kazuhiko Arase QRCode(MIT), qrcode-terminal(Apache-2.0) 배포본에서 묶음 */\n';
out += '(function () {\nvar M = {}, C = {};\n';
out += 'function req(n) { n = n.replace(/^\\.\\//, "").replace(/\\.js$/, "") || "index"; if (C[n]) return C[n].exports; var m = C[n] = { exports: {} }; M[n](m, m.exports); return m.exports; }\n';
for (const f of files) {
  out += `M[${JSON.stringify(f.replace(/\.js$/, ''))}] = function (module, exports) { var require = req;\n${fs.readFileSync(path.join(dir, f), 'utf8')}\n};\n`;
}
out += 'window.QRCode = req("index"); window.QRErrorCorrectLevel = req("QRErrorCorrectLevel");\n})();\n';
fs.writeFileSync(path.join(__dirname, '..', 'public', 'qrcode.js'), out);
