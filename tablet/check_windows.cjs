/* 启动独立桌面包，测试窗口和后端是否都使用测试文献库。 */
const { _electron } = require(process.env.EASYREAD_PLAYWRIGHT || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
(async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-tablet-check-'));
  const exe = path.resolve(__dirname, '../windows-test/EasyRead/EasyRead.exe');
  const app = await _electron.launch({ executablePath: exe, env: {...process.env, EASYREAD_TABLET_HOME: home} });
  try {
    const page = await app.firstWindow();
    await page.waitForFunction(() => !!window.easyreadTabs, null, {timeout: 40000});
    const result = await app.evaluate(({app}) => ({version:app.getVersion(),profile:app.getPath('userData')}));
    if(!result.profile.endsWith('EasyRead-Tablet-Test') || !page.url().startsWith('http://127.0.0.1:')) throw Error('测试包目录或后端地址不匹配');
    console.log(JSON.stringify({...result, window: new URL(page.url()).pathname},null,2));
  } finally {
    await app.close();
    if(path.dirname(home)===os.tmpdir() && path.basename(home).startsWith('easyread-tablet-check-')) fs.rmSync(home,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1});
